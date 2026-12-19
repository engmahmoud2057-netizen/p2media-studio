-- No backfill. Operators may enroll only independently approved, asset-verified content.
CREATE TABLE IF NOT EXISTS evergreen_reserve (
 channel_id TEXT NOT NULL, episode_id TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'READY' CHECK(status IN ('READY','CONSUMED','WITHDRAWN')),
 approved_script_json TEXT NOT NULL CHECK(json_valid(approved_script_json)),
 assets_receipt TEXT NOT NULL CHECK(length(trim(assets_receipt))>0),
 approved_at TEXT NOT NULL, consumed_key TEXT UNIQUE, consumed_at TEXT,
 PRIMARY KEY(channel_id,episode_id),
 CHECK(coalesce(json_extract(approved_script_json,'$.workday_provenance.agt07_review.decision'),'')='APPROVE'),
 CHECK(length(coalesce(json_extract(approved_script_json,'$.workday_provenance.agt07_review.trace_id'),''))>0)
);
CREATE TRIGGER IF NOT EXISTS evergreen_require_approval BEFORE INSERT ON evergreen_reserve
WHEN NOT EXISTS (
 SELECT 1 FROM creator_episodes e JOIN omega_execution_traces t ON t.execution_id=json_extract(NEW.approved_script_json,'$.workday_provenance.agt07_review.trace_id')
 JOIN omega_audit_log a ON a.id=NEW.assets_receipt AND a.channel_id=e.channel_id
 WHERE e.channel_id=NEW.channel_id AND e.id=NEW.episode_id AND e.script_json=NEW.approved_script_json
 AND e.publish_status='evergreen_reserved' AND e.ypp_verdict='MONETIZATION_SAFE'
 AND nullif(trim(e.youtube_video_id),'') IS NULL AND nullif(trim(e.tiktok_publish_id),'') IS NULL
 AND length(trim(e.title_ar))>0 AND json_array_length(e.script_json,'$.scenes')>=3
 AND t.employee_id='AGT-07' AND t.channel_id=e.channel_id
 AND json_extract(t.actual_model_and_provider_json,'$.provider_returned')=1
 AND a.action='EVERGREEN_ASSETS_AND_REPETITION_VERIFIED' AND a.outcome='PASS' AND a.correlation_id=e.id
) BEGIN SELECT RAISE(ABORT,'EVERGREEN_PROOF_REQUIRED'); END;
CREATE TRIGGER IF NOT EXISTS evergreen_no_reuse BEFORE UPDATE ON evergreen_reserve
WHEN OLD.status!='READY' OR NEW.channel_id!=OLD.channel_id OR NEW.episode_id!=OLD.episode_id
 OR NEW.approved_script_json!=OLD.approved_script_json OR NEW.assets_receipt!=OLD.assets_receipt
BEGIN SELECT RAISE(ABORT,'EVERGREEN_IMMUTABLE'); END;
