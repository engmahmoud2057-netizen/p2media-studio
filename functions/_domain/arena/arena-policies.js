/**
 * P2Media Clean Architecture — Arena Cycle Pure Tool Catalog & Normalizers (Domain)
 * ==================================================================================
 */

import { CREATOR_AGENTS_10 } from "../media/creator-core-policies.js";
import { PUBLIC_WORKDAY_READ_TOOLS } from "../provider/dual-routing-policies.js";

export const ARENA_TOOL_CATALOG = Object.freeze({
  ...PUBLIC_WORKDAY_READ_TOOLS,
  experimental_wasm: 'Arena-only: create and run an import-free WebAssembly text module exporting run with numeric parameters/results. Args: {"wat":"(module ...)","args":[...]}. Reuse by replacing wat with sha256 within this run. Returns result, fuel, duration and digest. Experimental only. No file/network access.',
  run_employee_validator_tool: 'Arena-only: execute a previously persisted employee-authored declarative JSON validator tool against a candidate spec. Args: {"sha256":"<64-hex>" or "tool_name":"...","candidate_spec":{...}}. Returns deterministic per-check pass/fail diagnostics.',
  quran_ayah_lookup: 'Live official api.alquran.cloud lookup. Args: {"surah":1..114,"ayah":1..286}. Returns exact Uthmani Arabic script and verified human reciter audio reference (ar.alafasy).',
  render_short_visual_artifact: 'Renders a real 1080x1920 Arabic Shorts overlay PNG + composite frame + MP4 via Studio engine_c_motion_board. Args: {"headline_ar":"...","graphic_style":"editorial_luxury|modern_bento_glass|kinetic_spotlight|split_cinematic|centered_card","accent_hex":"#RRGGBB","bg_hex":"#RRGGBB","highlight_mode":"glow|pill|underline|none","eyebrow_ar":"...","body_ar":"...","citation_ar":"..."} or {"items":[...]}.',
  measure_artifact_objective_gates: 'Deterministically measures an already rendered artifact. Args: {"artifact_id":"ART-..."} (or explicit overlay_png_path + composite_png_path). Returns wcag_contrast_ratio, accent_wcag_contrast_ratio, min_wcag_contrast_ratio, safe_zone_compliance_pct, religious_guard_passed, creative_gate_passed, technical_gate_passed.',
  run_artifact_ab_experiment: 'Renders AND measures a complete preregistered paired A/B experiment in ONE call across >=3 distinct samples (no manual rendering needed first). Args: {"question_ar":"...","hypothesis_ar":"...","metric":"wcag_contrast_ratio|accent_wcag_contrast_ratio|min_wcag_contrast_ratio|safe_zone_compliance_pct|overall_artifact_pass_rate","min_delta":0.5,"baseline_params":{"graphic_style":"...","accent_hex":"#RRGGBB","bg_hex":"#RRGGBB","highlight_mode":"..."},"challenger_params":{"graphic_style":"...","accent_hex":"#RRGGBB","bg_hex":"#RRGGBB","highlight_mode":"..."},"samples":[{"headline_ar":"...","body_ar":"...","citation_ar":"...","eyebrow_ar":"..."}, ...]}.',
});

export const RUNNER_EXECUTED_TOOLS = new Set([
  'experimental_wasm',
  'run_employee_validator_tool',
  'render_short_visual_artifact',
  'measure_artifact_objective_gates',
  'run_artifact_ab_experiment',
]);

export const VALID_AGENT_IDS = new Set(CREATOR_AGENTS_10.map(a => a.id));


export function normalizeArenaTool(obj, catalog, nativeToolCalls = null, reusableTools = null) {
  const parseArgs = (raw) => {
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch { return null; }
    }
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  };
  const normalizeArgs = (tool, args) => {
    if (tool !== 'run_employee_validator_tool' || !args || typeof args !== 'object') return args;
    if (args.candidate_spec && typeof args.candidate_spec === 'object') return args;
    if (args.spec && typeof args.spec === 'object') {
      const { spec, ...rest } = args;
      return { ...rest, candidate_spec: spec };
    }
    return args;
  };
  const resolvePersisted = (name, args) => {
    if (typeof name !== 'string') return null;
    if (Object.hasOwn(catalog, name)) return { tool: name, args: normalizeArgs(name, args) };
    if (Object.hasOwn(catalog, 'run_employee_validator_tool') && Array.isArray(reusableTools)) {
      const low = name.trim().toLowerCase();
      const matched = reusableTools.filter((t) => String(t?.tool_name || '').toLowerCase() === low);
      if (matched.length === 1 && matched[0].sha256) {
        return {
          tool: 'run_employee_validator_tool',
          args: normalizeArgs('run_employee_validator_tool', { ...args, sha256: matched[0].sha256, tool_name: matched[0].tool_name }),
        };
      }
    }
    return null;
  };
  if (Array.isArray(nativeToolCalls) && nativeToolCalls.length > 0) {
    const first = nativeToolCalls[0];
    const fn = first?.function || first;
    const args = parseArgs(fn?.arguments ?? fn?.args ?? fn?.params ?? {});
    if (args) {
      const res = resolvePersisted(fn?.name ?? fn?.tool, args);
      if (res) return res;
    }
  }
  if (Array.isArray(obj?.tool_calls) && obj.tool_calls.length > 0) {
    const first = obj.tool_calls[0];
    const fn = first?.function || first;
    const args = parseArgs(fn?.arguments ?? fn?.args ?? fn?.params ?? {});
    if (args) {
      const res = resolvePersisted(fn?.name ?? fn?.tool, args);
      if (res) return res;
    }
  }
  const request = obj?.tool_request;
  if (request !== undefined && request !== null) {
    const flat = typeof request === 'string';
    const tool = flat ? request : (request?.tool ?? request?.name);
    const args = parseArgs(flat ? (obj.params ?? obj.args ?? obj.arguments ?? {}) : (request.args ?? request.params ?? request.arguments ?? {}));
    if (args) {
      const res = resolvePersisted(tool, args);
      if (res) return res;
    }
    return null;
  }
  if (typeof obj?.tool === 'string' && Object.hasOwn(catalog, obj.tool)) {
    const args = parseArgs(obj.args ?? obj.params ?? obj.arguments ?? {});
    if (args) return { tool: obj.tool, args: normalizeArgs(obj.tool, args) };
  }
  return null;
}

export function buildArenaOpenAiTools(trialTools, reusableTools = []) {
  const persistedCatalogHint = Array.isArray(reusableTools) && reusableTools.length > 0
    ? ' Persisted tools: ' + reusableTools.slice(0, 6).map((t) =>
      `${t.tool_name || 'tool'}(sha256=${String(t.sha256 || '').slice(0, 64)},author=${t.author_agent_id || 'employee'},purpose=${String(t.purpose_ar || '').slice(0, 48)})`
    ).join('; ')
    : '';
  const schemas = {
    quran_ayah_lookup: {
      type: 'object',
      properties: {
        surah: { type: 'integer', minimum: 1, maximum: 114 },
        ayah: { type: 'integer', minimum: 1, maximum: 286 },
      },
      required: ['surah', 'ayah'],
    },
    render_short_visual_artifact: {
      type: 'object',
      properties: {
        headline_ar: { type: 'string' }, body_ar: { type: 'string' },
        eyebrow_ar: { type: 'string' }, citation_ar: { type: 'string' },
        graphic_style: { type: 'string' }, accent_hex: { type: 'string' },
        bg_hex: { type: 'string' }, highlight_mode: { type: 'string' },
      },
      required: ['headline_ar'],
    },
    measure_artifact_objective_gates: {
      type: 'object',
      properties: { artifact_id: { type: 'string' } },
      required: ['artifact_id'],
    },
    run_employee_validator_tool: {
      type: 'object',
      properties: {
        sha256: { type: 'string' },
        tool_name: { type: 'string' },
        candidate_spec: { type: 'object' },
        spec: { type: 'object' },
      },
      required: ['candidate_spec'],
    },
    experimental_wasm: {
      type: 'object',
      properties: {
        wat: { type: 'string' },
        sha256: { type: 'string' },
        args: { type: 'array', items: { type: 'number' } },
      },
    },
  };
  return Object.entries(trialTools || {}).map(([name, desc]) => ({
    type: 'function',
    function: {
      name,
      description: (name === 'run_employee_validator_tool' ? `${String(desc || '')}${persistedCatalogHint}` : String(desc || '')).slice(0, 1200),
      parameters: schemas[name] || { type: 'object', properties: {} },
    },
  }));
}

export function executableSkills(rows) {
  return rows.filter(s => s.procedure_ar).map(s => ({id:s.id, key:s.skill_key,
    procedure_ar:s.procedure_ar, evidence_id:s.evidence_id}));
}

