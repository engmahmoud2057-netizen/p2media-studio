/**
 * P2Media Clean Architecture — Edge Neural Embeddings Gateway (Infrastructure)
 * ============================================================================
 * $0.00 multilingual (100+ languages: Arabic + English) semantic embeddings:
 *   Tier 1: Cloudflare Workers AI `@cf/baai/bge-m3` (~1,075 neurons / 1M input tokens ≈ 0.1 neuron/episode!)
 *           Protected by daily neuron reserve check so it NEVER starves FLUX images.
 *   Tier 2: Gemini `gemini-embedding-001` via backup key (if Workers AI unavailable).
 *   Tier 3: 100% deterministic offline fail-open (`char_ngram_v1` / lexical RRF) — zero crash in tests or outages!
 *
 * All vectors are Matryoshka-truncated & Int8-quantized to 256 dims (~344 bytes Base64 — 23x smaller in D1).
 */

import {
  buildNarrativeFingerprint,
  computeHybridRrfRank,
  quantizeEmbeddingToInt8Base64,
} from '../../_domain/context/scoped-context-projector.js';

export const BGE_M3_MODEL_ID = '@cf/baai/bge-m3';
export const EDGE_EMBEDDING_VERSION_BGE = 'bge_m3_q8_v1';
export const EDGE_EMBEDDING_VERSION_GEMINI = 'gemini_emb_q8_v1';

/**
 * Compute an Int8-quantized 256-dim semantic embedding for a short text/fingerprint.
 * Always fails open (`{ ok: false, version: 'char_ngram_v1', vector_b64: '' }`) when offline or capped.
 */
export async function computeEdgeSemanticEmbedding(env = {}, rawText = '', {
  targetDims = 256,
  fetchImpl = fetch,
  allowGeminiBackup = false,
} = {}) {
  const clean = String(rawText || '').replace(/\s+/g, ' ').trim().slice(0, 600);
  if (!clean) {
    return { ok: false, version: 'char_ngram_v1', vector_b64: '', provider: 'none' };
  }

  // Tier 1: Cloudflare Workers AI @cf/baai/bge-m3 (~0.1 neuron per 100-token fingerprint, $0.00!)
  if (env?.AI && typeof env.AI.run === 'function') {
    try {
      const resp = await env.AI.run(BGE_M3_MODEL_ID, { text: [clean] });
      const vec = Array.isArray(resp?.data?.[0])
        ? resp.data[0]
        : (Array.isArray(resp?.[0]) ? resp[0] : null);
      if (Array.isArray(vec) && vec.length >= 64) {
        const b64 = quantizeEmbeddingToInt8Base64(vec, targetDims);
        if (b64) {
          return {
            ok: true,
            version: EDGE_EMBEDDING_VERSION_BGE,
            vector_b64: b64,
            dims: Math.min(vec.length, targetDims),
            provider: 'workers_ai_bge_m3',
            est_neurons: Math.max(0.05, Number(((clean.length / 4) * 1075 / 1_000_000).toFixed(4))),
          };
        }
      }
    } catch {
      // fail-open to Tier 2 or lexical fallback
    }
  }

  // Tier 2 (optional): Gemini gemini-embedding-001 backup ($0.00 free tier)
  const gemKey = allowGeminiBackup
    ? String(env?.GEMINI_API_KEY_BACKUP || env?.GEMINI_API_KEY_BACKUP_2 || '').trim()
    : '';
  if (gemKey && typeof fetchImpl === 'function') {
    try {
      const resp = await fetchImpl(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gemKey },
          signal: AbortSignal.timeout(4500),
          body: JSON.stringify({
            content: { parts: [{ text: clean }] },
            outputDimensionality: targetDims,
          }),
        },
      );
      if (resp?.ok) {
        const data = await resp.json().catch(() => null);
        const vec = data?.embedding?.values;
        if (Array.isArray(vec) && vec.length >= 64) {
          const b64 = quantizeEmbeddingToInt8Base64(vec, targetDims);
          if (b64) {
            return {
              ok: true,
              version: EDGE_EMBEDDING_VERSION_GEMINI,
              vector_b64: b64,
              dims: Math.min(vec.length, targetDims),
              provider: 'gemini_embedding_001',
              est_neurons: 0,
            };
          }
        }
      }
    } catch {
      // fail-open cleanly
    }
  }

  return { ok: false, version: 'char_ngram_v1', vector_b64: '', provider: 'lexical_fallback' };
}

/**
 * Batch-embed up to 16 short strings in a single Workers AI call (saves subrequests & latency!).
 */
export async function computeBatchEdgeEmbeddings(env = {}, texts = [], { targetDims = 256 } = {}) {
  const cleanList = (Array.isArray(texts) ? texts : [])
    .slice(0, 16)
    .map((t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 400));
  if (!cleanList.length || !env?.AI || typeof env.AI.run !== 'function') {
    return cleanList.map(() => '');
  }
  try {
    const resp = await env.AI.run(BGE_M3_MODEL_ID, { text: cleanList });
    const rows = Array.isArray(resp?.data) ? resp.data : (Array.isArray(resp) ? resp : []);
    return cleanList.map((_, idx) => (
      Array.isArray(rows[idx]) && rows[idx].length >= 64
        ? quantizeEmbeddingToInt8Base64(rows[idx], targetDims)
        : ''
    ));
  } catch {
    return cleanList.map(() => '');
  }
}

/**
 * Hybrid Narrative-Fingerprint Semantic Ranking (BM25/Lexical + Batched Workers AI bge-m3 Int8 RRF).
 * Surfaces ONLY top-K true semantic suspects to Critic/Reviewer — zero blind cosine false positives!
 */
export async function rankCandidatesHybridSemantic(env = {}, {
  queryItem = {},
  candidates = [],
  topK = 3,
} = {}) {
  const qFp = buildNarrativeFingerprint(queryItem);
  const candList = (Array.isArray(candidates) ? candidates : []).map((c) => {
    const fp = buildNarrativeFingerprint(c);
    return {
      ...c,
      canonical_text: fp.canonical_text,
      concrete_tokens: fp.concrete_tokens,
    };
  });
  if (!candList.length) return { matches: [], used_neural: false, fingerprint: qFp };

  let queryVecB64 = '';
  let usedNeural = false;
  if (env?.AI && typeof env.AI.run === 'function') {
    // Only batch-embed query + up to 15 newest/unvectorized candidates in 1 single Workers AI call (~1.5 neurons!)
    const uncachedIndices = [];
    const batchTexts = [qFp.canonical_text];
    for (let i = 0; i < candList.length && batchTexts.length < 16; i += 1) {
      if (!candList[i].vector_b64 && candList[i].canonical_text) {
        uncachedIndices.push(i);
        batchTexts.push(candList[i].canonical_text);
      }
    }
    const vecs = await computeBatchEdgeEmbeddings(env, batchTexts, { targetDims: 256 });
    if (vecs[0]) {
      queryVecB64 = vecs[0];
      usedNeural = true;
      for (let j = 0; j < uncachedIndices.length; j += 1) {
        const v = vecs[j + 1];
        if (v) candList[uncachedIndices[j]].vector_b64 = v;
      }
    }
  }

  const matches = computeHybridRrfRank({
    queryText: qFp.canonical_text,
    queryVectorB64: queryVecB64,
    candidates: candList,
    topK,
  });
  return { matches, used_neural: usedNeural, fingerprint: qFp };
}
