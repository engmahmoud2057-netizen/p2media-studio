/**
 * P2Media Clean Architecture — Telegram Executive Backward-Compatible Facade
 * ===========================================================================
 */

export {
  SENSITIVE_EXTERNAL_ACTIONS,
  PROACTIVE_CATEGORIES,
  INSTITUTIONAL_REPORT_CATEGORIES,
  sanitizeOutgoingExecutiveReply,
} from "./_domain/telegram/telegram-executive-policies.js";

export {
  OMEGA_PHASE6_CONSTANTS,
  EMPLOYEE_AUTHORIZED_TOOLS,
  isTelegramExecutiveEnabled,
  verifyTelegramFounderAndUpdate,
  resolveEmployeeAndChannelFromEgyptianText,
  buildGroundedEmployeeContext,
  completeTrackedTaskWithEvidence,
  authorizeSensitiveTelegramAction,
  handleOmegaTelegramExecutiveMessage,
  dispatchProactiveExecutiveDigest,
  retryFailedProactiveOutbox,
  deliverInstitutionalTelegramReport,
  buildCompactFounderIntelligenceFeed,
} from "./_application/telegram/telegram-executive-use-cases.js";
