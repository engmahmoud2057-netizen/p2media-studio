/**
 * P2Media Clean Architecture — Executive Tools Backward-Compatible Facade
 * ========================================================================
 */

export {
  PREAUTHORIZED_INTERNAL_TASK_TYPES,
  PAUSED_CHANNEL_READONLY_TASK_TYPES,
} from "./_domain/tools/executive-tool-policies.js";

export {
  readAutonomyTablesSummary,
  authorizeDurableExecutiveTaskCreation,
} from "./_infrastructure/tools/autonomy-tables-and-github-reader.js";

export {
  EXECUTIVE_TOOL_REGISTRY,
  EXECUTIVE_TOOL_NAMES,
  describeExecutiveToolCatalogForPrompt,
  executeAuthorizedExecutiveTool,
  parseExecutiveModelResponse,
  runAutonomousExecutiveLoop,
} from "./_application/tools/executive-tool-runtime-use-case.js";
