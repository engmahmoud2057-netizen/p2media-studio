CREATE TABLE IF NOT EXISTS studio_transport_receipts (
 id TEXT PRIMARY KEY, request_id TEXT NOT NULL, position INTEGER NOT NULL, provider TEXT NOT NULL,
 model TEXT, http_status INTEGER, elapsed_ms INTEGER NOT NULL, error_code TEXT,
 cost_status TEXT NOT NULL, quota_status TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS studio_request ON studio_transport_receipts(request_id, position);
CREATE TABLE IF NOT EXISTS studio_rejected_drafts (
 id TEXT PRIMARY KEY, channel_id TEXT NOT NULL, slot_key TEXT NOT NULL, attempt INTEGER NOT NULL,
 payload TEXT NOT NULL, failing_field TEXT NOT NULL, reason TEXT NOT NULL, notes_json TEXT NOT NULL,
 created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS studio_ops (
 id TEXT PRIMARY KEY, status TEXT NOT NULL, due_at TEXT, attempts INTEGER DEFAULT 0,
 result_json TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO studio_ops(id,status,due_at) VALUES ('reset-20261220','SCHEDULED','2026-12-20T00:03:00Z');
CREATE TABLE IF NOT EXISTS omega_orphan_refs (
 execution_id TEXT NOT NULL, channel_id TEXT NOT NULL, ref TEXT NOT NULL, status TEXT DEFAULT 'ORPHAN_REF',
 created_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(execution_id,channel_id,ref)
);
INSERT OR IGNORE INTO omega_orphan_refs(execution_id,channel_id,ref)
 SELECT t.execution_id,t.channel_id,r.value FROM omega_execution_traces t,
 json_each(CASE WHEN json_valid(t.retrieved_knowledge_ids_json) THEN t.retrieved_knowledge_ids_json ELSE '[]' END) r
 WHERE (r.value GLOB 'KNW-*' OR r.value GLOB 'EMEM-*' OR r.value GLOB 'MEM-*' OR r.value GLOB 'mem:*')
 AND NOT EXISTS(SELECT 1 FROM employee_individual_memory m WHERE m.channel_id=t.channel_id AND (r.value=m.id OR r.value='mem:'||m.id))
 AND NOT EXISTS(SELECT 1 FROM creator_agent_memory m WHERE m.channel_id=t.channel_id AND r.value=m.id)
 AND NOT EXISTS(SELECT 1 FROM omega_knowledge m WHERE m.channel_id=t.channel_id AND r.value=m.id)
 OR (r.value GLOB 'disc:*' AND NOT EXISTS (SELECT 1 FROM omega_curiosity_discoveries x WHERE x.channel_id=t.channel_id AND x.id=substr(r.value,6)))
 OR (r.value GLOB 'salma:*' AND NOT EXISTS (SELECT 1 FROM salma_learning_findings x WHERE x.channel_id=t.channel_id AND x.id=substr(r.value,7)))
 OR (r.value GLOB 'dec:*' AND NOT EXISTS (SELECT 1 FROM company_decision_ledger x WHERE x.channel_id=t.channel_id AND x.id=substr(r.value,5)))
 OR (r.value GLOB 'exp:*' AND NOT EXISTS (SELECT 1 FROM omega_scientific_experiments x WHERE x.channel_id=t.channel_id AND x.id=substr(r.value,5)))
 OR (r.value GLOB 'cre:*' AND NOT EXISTS (SELECT 1 FROM omega_collab_proposals x WHERE x.channel_id=t.channel_id AND x.id=substr(r.value,5)))
 OR (r.value GLOB 'gap:*' AND NOT EXISTS (SELECT 1 FROM omega_forge_radar_signals x WHERE x.channel_id=t.channel_id AND x.id=substr(r.value,5)))
 OR (r.value GLOB 'radar:*' AND NOT EXISTS (SELECT 1 FROM omega_forge_radar_signals x WHERE x.channel_id=t.channel_id AND x.id=substr(r.value,7)))
 OR ((r.value GLOB 'syn:*' OR r.value GLOB 'SYN-*')
    AND NOT EXISTS (SELECT 1 FROM omega_synapse_playbooks p WHERE p.channel_id=t.channel_id AND (p.id=r.value OR 'syn:'||p.id=r.value))
    AND NOT EXISTS (SELECT 1 FROM omega_synapse_experiences e WHERE e.channel_scope=t.channel_id AND (e.id=r.value OR 'syn:'||e.id=r.value)));
CREATE TRIGGER IF NOT EXISTS studio_council_ayah_0 BEFORE INSERT ON creator_episodes
WHEN NEW.channel_id='tamanina_space' AND json_valid(NEW.script_json)
 AND (json_extract(NEW.script_json,'$.workday_provenance.slot') IS NOT NULL
 )
 AND (
   json_extract(NEW.script_json,'$.workday_provenance.slot') IS NULL OR
   CASE WHEN json_extract(NEW.script_json,'$.verse_mode')='REFLECTION_ONLY' THEN
     nullif(json_extract(NEW.script_json,'$.surah_ayah_ref'),'') IS NOT NULL OR EXISTS(
       SELECT 1 FROM json_each(NEW.script_json,'$.scenes') s WHERE json_extract(s.value,'$.is_quran_recitation')=1 OR nullif(json_extract(s.value,'$.surah_ayah_ref'),'') IS NOT NULL)
   ELSE
     NOT EXISTS (SELECT 1 FROM creator_meetings m WHERE m.id=NEW.meeting_id AND m.channel_id=NEW.channel_id
       AND json_extract(NEW.script_json,'$.workday_provenance.slot') IN ('primary','secondary')
       AND coalesce(json_extract(m.decision_json,'$.today_'||json_extract(NEW.script_json,'$.workday_provenance.slot')||'_slot.verse_mode'),'')!='REFLECTION_ONLY'
       AND nullif(json_extract(m.decision_json,'$.today_'||json_extract(NEW.script_json,'$.workday_provenance.slot')||'_slot.surah_ayah_ref'),'')=json_extract(NEW.script_json,'$.surah_ayah_ref'))
     OR EXISTS(SELECT 1 FROM json_each(NEW.script_json,'$.scenes') s
       WHERE (json_extract(s.value,'$.is_quran_recitation')=1 OR json_extract(s.value,'$.surah_ayah_ref') IS NOT NULL)
         AND json_extract(s.value,'$.surah_ayah_ref') IS NOT json_extract(NEW.script_json,'$.surah_ayah_ref'))
   END)
BEGIN SELECT RAISE(ABORT,'COUNCIL_AYAH_LOCK'); END;
CREATE TRIGGER IF NOT EXISTS studio_council_ayah_1 BEFORE UPDATE OF script_json,meeting_id,channel_id ON creator_episodes
WHEN NEW.channel_id='tamanina_space' AND json_valid(NEW.script_json)
 AND (json_extract(NEW.script_json,'$.workday_provenance.slot') IS NOT NULL
 OR json_extract(OLD.script_json,'$.workday_provenance.slot') IS NOT NULL)
 AND (
   json_extract(NEW.script_json,'$.workday_provenance.slot') IS NULL OR
   CASE WHEN json_extract(NEW.script_json,'$.verse_mode')='REFLECTION_ONLY' THEN
     nullif(json_extract(NEW.script_json,'$.surah_ayah_ref'),'') IS NOT NULL OR EXISTS(
       SELECT 1 FROM json_each(NEW.script_json,'$.scenes') s WHERE json_extract(s.value,'$.is_quran_recitation')=1 OR nullif(json_extract(s.value,'$.surah_ayah_ref'),'') IS NOT NULL)
   ELSE
     NOT EXISTS (SELECT 1 FROM creator_meetings m WHERE m.id=NEW.meeting_id AND m.channel_id=NEW.channel_id
       AND json_extract(NEW.script_json,'$.workday_provenance.slot') IN ('primary','secondary')
       AND coalesce(json_extract(m.decision_json,'$.today_'||json_extract(NEW.script_json,'$.workday_provenance.slot')||'_slot.verse_mode'),'')!='REFLECTION_ONLY'
       AND nullif(json_extract(m.decision_json,'$.today_'||json_extract(NEW.script_json,'$.workday_provenance.slot')||'_slot.surah_ayah_ref'),'')=json_extract(NEW.script_json,'$.surah_ayah_ref'))
     OR EXISTS(SELECT 1 FROM json_each(NEW.script_json,'$.scenes') s
       WHERE (json_extract(s.value,'$.is_quran_recitation')=1 OR json_extract(s.value,'$.surah_ayah_ref') IS NOT NULL)
         AND json_extract(s.value,'$.surah_ayah_ref') IS NOT json_extract(NEW.script_json,'$.surah_ayah_ref'))
   END)
BEGIN SELECT RAISE(ABORT,'COUNCIL_AYAH_LOCK'); END;
