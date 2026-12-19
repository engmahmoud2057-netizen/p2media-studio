import {measuredRequest} from './_studio-transport.js';
import { hydrateEnvConfig } from './_omega-env-config.js';

export async function onRequest(context) {
  const hydrated = hydrateEnvConfig(context.env);
  if (hydrated !== context.env) {
    try {
      context.env = hydrated;
    } catch {
      // Host context.env is read-only; route handlers also call hydrateEnvConfig when needed.
    }
  }
  return measuredRequest(hydrated,()=>context.next());
}
