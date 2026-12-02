// The product's name, and every older name it once had. Old names live only here (scripts/rename-sanchalak.mjs skips
// this file), so migrations and back-compat read them from one place.
export const NAME = 'Sanchalak'; // in running text
export const CLI = 'sanchalak'; // the command, the npm package, folder names

export const LEGACY_CLI = ['conductor-ai', 'conductor'];
export const LEGACY_DIRS = ['.conductor-ai', '.conductor'];
export const LEGACY_GLOBAL_DIRS = ['conductor-ai', 'conductor']; // under ~/.config (or XDG_CONFIG_HOME)
export const LEGACY_GIT_DIRS = ['conductor-ai']; // under .git/
export const LEGACY_BRANCH_PREFIXES = ['conductor-ai/', 'conductor/'];
export const LEGACY_MCP_KEYS = ['conductor-ai', 'conductor'];
export const LEGACY_TOOL_PREFIX = 'conductor_ai_';
export const LEGACY_URI_SCHEMES = ['conductor-ai'];
export const LEGACY_ENV_PREFIX = 'CONDUCTOR_AI_';
export const LEGACY_HOME_ENV = 'CONDUCTOR_HOME';
