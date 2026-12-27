/**
 * P2Media Clean Architecture — Pure Security Credential Leak Policy (Domain Layer)
 * =================================================================================
 * Zero I/O, zero DB, zero HTTP, zero framework imports.
 * Shared single source of truth for detecting secret tokens/keys before persistence or prompting.
 */

export const CREDENTIAL_PATTERNS = [
  /AIza[0-9A-Za-z_-]{20,}/,
  /ya29\.[0-9A-Za-z_-]{15,}/,
  /1\/\/[0-9A-Za-z_-]{20,}/,
  /GOCSPX-[0-9A-Za-z_-]{10,}/,
  /ghp_[0-9A-Za-z]{20,}/,
  /hf_[0-9A-Za-z]{20,}/,
  /sk-[0-9A-Za-z]{20,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:client_secret|refresh_token|access_token|api_key|bearer|password|studio_bridge_key)\s*[:=]\s*['"]?[A-Za-z0-9_./-]{8,}/i,
];

export function containsCredentialPattern(text) {
  const s = String(text || '');
  return CREDENTIAL_PATTERNS.some((re) => re.test(s));
}
