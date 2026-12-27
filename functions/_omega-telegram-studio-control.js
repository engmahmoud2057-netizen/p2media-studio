/**
 * P2Media Clean Architecture — Telegram Studio Control Backward-Compatible Facade
 * ================================================================================
 */

export {
  TELEGRAM_CONVERSATIONAL_WRITE_BLOCK_CODE,
  STUDIO_ACTION_TYPES,
  blockUnconfirmedConversationalStudioWrite,
  parseFounderStudioCallbackData,
  buildFounderStudioConfirmationCard,
} from "./_domain/telegram/studio-control-policies.js";

export {
  inspectEpisodeForStudioAction,
  prepareFounderStudioConfirmation,
  processFounderStudioCallbackAction,
} from "./_application/telegram/studio-control-use-cases.js";
