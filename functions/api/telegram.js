/**
 * P2Media Clean Architecture — Telegram Webhook HTTP Controller & Backward-Compatible Facade
 * ===========================================================================================
 */

import { handleTelegramWebhookPost } from "../_application/telegram/telegram-recovery-and-webhook-use-cases.js";

export {
  TELEGRAM_TREND_QUERY_REGEX,
  CHANNEL_OPERATIONAL_STATUS_REGEX,
  getSimpleTelegramAnswer,
  classifyOperationalContext,
  resolveHonestExecutionState,
  isDirectOperationalShiftQuestion,
  evaluateTelegramCognitiveVerification,
} from "../_domain/telegram/telegram-policies.js";

export { fetchLiveGitHubStudioRuns } from "../_infrastructure/telegram/telegram-transport-gateway.js";

export {
  inspectChannelOperationalStatus,
  routeQuestionToResponsibleEmployee,
  buildGroundedTelegramSystemPrompt,
  getPlannedOperationalWindows,
  buildPrivateTelegramPrompt,
  isDirectChannelStatusQuestion,
  buildDeterministicLiveShiftReportAr,
} from "../_application/telegram/telegram-status-and-prompt-use-cases.js";

export {
  runTelegramReasoning,
  handleHumanDirectorMessage,
} from "../_application/telegram/handle-human-director-message-use-case.js";

export {
  recoverFailedShift,
  recoverUnansweredFounderMessages,
} from "../_application/telegram/telegram-recovery-and-webhook-use-cases.js";

export async function onRequestPost(context) {
  return handleTelegramWebhookPost(context);
}
