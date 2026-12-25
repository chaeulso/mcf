import 'dotenv/config';

function num(key, fallback) {
  const raw = process.env[key];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function list(key, fallback = []) {
  const raw = process.env[key];
  if (!raw) return fallback;
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

export const config = {
  server: {
    host: process.env.MC_HOST || 'localhost',
    port: num('MC_PORT', 25565),
    version: process.env.MC_VERSION || null,
    auth: process.env.MC_AUTH || 'offline',
    username: process.env.MC_USERNAME || 'BotFramework',
    password: process.env.MC_PASSWORD || undefined,
    loginCommand: process.env.MC_LOGIN_COMMAND || 'login',
    loginPassword: process.env.MC_LOGIN_PASSWORD || '',
    connectTimeout: num('MC_CONNECT_TIMEOUT', 30000),
  },
  bot: {
    prefix: process.env.COMMAND_PREFIX || '/',
    owners: list('OWNER_NAMES', ['Steve']),
    reconnectDelayMs: num('RECONNECT_DELAY_MS', 5000),
    switchServer: process.env.MC_SWITCH_SERVER || 'survivalsf',
    switchDelayMs: num('MC_SWITCH_DELAY_MS', 8000),
    visual: {
      enabled: (process.env.VISUAL_ENABLED || 'true') !== 'false',
      port: num('VISUAL_PORT', 8787),
      tunnel: (process.env.VISUAL_TUNNEL || 'true') !== 'false',
    },
  },
  logLevel: process.env.LOG_LEVEL || 'info',
};
