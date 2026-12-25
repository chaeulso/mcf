import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const LOG_DIR = path.resolve(process.cwd(), 'logs');
const LOG_FILE = path.join(LOG_DIR, 'chat.log');

const strip = (s) => String(s ?? '').replace(/§./g, '').replace(/\u00a0/g, ' ').trim();

const NAME_PATTERNS = [
  /^<([A-Za-z0-9_]{2,16})>\s?(.*)$/,
  /^\[[^\]]*\]\s*<([A-Za-z0-9_]{2,16})>\s?(.*)$/,
  /^\{[^}]*\}\s*([A-Za-z0-9_]{2,16})\s*[:»➤›>]\s*(.*)$/,
];

export default {
  name: 'chat',

  async init(ctx) {
    const { bot, logger, commands, bus } = ctx;
    await mkdir(LOG_DIR, { recursive: true });

    // Dedupe across the native "chat" event and the universal "messagestr" stream.
    const recent = new Map();
    const isDup = (key) => {
      const now = Date.now();
      for (const [k, t] of recent) if (now - t > 2000) recent.delete(k);
      if (recent.has(key)) return true;
      recent.set(key, now);
      return false;
    };

    const SERVER_NAMES = new Set([
      'server', 'account', 'mine', 'tempfly', 'system', 'admin', 'info', 'staff',
      'console', 'broadcast', 'alert', 'tips', 'guild', 'party', 'global', 'local',
    ]);

    const parsePlayerChat = (line) => {
      // 1) Standard/plugin formats
      for (const re of NAME_PATTERNS) {
        const m = line.match(re);
        if (m) return { username: m[1], message: m[2] };
      }

      // 2) Any online player name, whatever the separator/plugin format is.
      const names = Object.keys(bot.players || {}).sort((a, b) => b.length - a.length);
      for (const name of names) {
        if (name === bot.username) continue;
        const idx = line.indexOf(name);
        if (idx === -1) continue;
        const before = line.slice(0, idx);
        const after = line.slice(idx + name.length);
        // require the name token to be standalone
        if (/[A-Za-z0-9_]/.test(before.slice(-1))) continue;
        if (/[A-Za-z0-9_]/.test(after.slice(0, 1))) continue;
        const msg = after.replace(/^[\s:»➤›>|¦•·~\-–—▶▸▹►˃˖』】)\]》]+/, '').trim();
        if (!msg) continue;
        if (/^(joined|left|was|is|has|have|died|kicked|disconnected|connected|the)\b/i.test(msg)) continue;
        // name must appear in the leading part of the line (prefix ok, not in the middle of a sentence)
        if (before.length > name.length + 40) continue;
        return { username: name, message: msg };
      }

      // 3) Generic fallback: any "<token> <separator> <message>" line
      const generic = line.match(/^(?:[^A-Za-z0-9_]*)([A-Za-z0-9_]{2,16})\s*[:»➤›>|¦▶▸▹►˃]\s*(.+)$/);
      if (generic) {
        const candidate = generic[1];
        if (!SERVER_NAMES.has(candidate.toLowerCase())) {
          return { username: candidate, message: generic[2] };
        }
      }

      // 4) Fallback with prefix before the name: [rank] name: msg
      const prefixed = line.match(/([A-Za-z0-9_]{2,16})\s*[:»➤›>|¦▶▸▹►˃]\s*(.+)$/);
      if (prefixed && !SERVER_NAMES.has(prefixed[1].toLowerCase())) {
        return { username: prefixed[1], message: prefixed[2] };
      }
      return null;
    };

    const handle = async (rawLine, { username = null, message = null, source = null } = {}) => {
      const clean = strip(rawLine);
      if (!clean) return;

      let name = username;
      let msg = message;
      if (name) {
        source = 'player';
        if (msg === null || msg === undefined) msg = clean;
      } else {
        const parsed = parsePlayerChat(clean);
        if (parsed) {
          name = parsed.username;
          msg = parsed.message;
          source = 'player';
        } else {
          msg = clean;
          source = 'server';
        }
      }

      msg = strip(msg);
      if (!name && !msg) return;
      if (name === bot.username) return;

      const key = name ? `P|${name}|${msg}` : `S|${msg}`;
      if (isDup(key)) return;

      bus.safeEmit('chat', {
        username: name,
        message: msg,
        kind: source,
        raw: clean,
      });

      const line = name ? `<${name}> ${msg}` : `[server] ${msg}`;
      appendFile(LOG_FILE, `${new Date().toISOString()} ${line}\n`).catch((err) =>
        logger.warn('gagal menulis chat.log:', err.message)
      );

      if (source === 'player' && name) {
        if (commands.prefix && msg.startsWith(commands.prefix)) {
          await commands.dispatch(
            { type: 'chat', username: name, reply: (m) => bot.chat(String(m)) },
            msg
          );
          return;
        }
        if (/\b(hi|hello|hai|halo)\b/i.test(msg)) bot.chat(`Halo, ${name}!`);
      }
    };

    // Native chat event (fast path).
    bot.on('chat', (username, message) => {
      handle(`<${username}> ${message}`, { username, message, source: 'player' });
    });

    // Universal stream: EVERY line the server sends goes through here,
    // including player chat from any plugin and all server messages.
    // For modern (1.19+) player chat, mineflayer passes the sender UUID as
    // the 4th argument; map it to a username so the name is never lost.
    bot.on('messagestr', (raw, position, _msgObj, sender) => {
      let username = null;
      if (position === 'chat' && sender) {
        for (const [name, pl] of Object.entries(bot.players || {})) {
          if (pl && pl.uuid === sender) { username = name; break; }
        }
      }
      handle(String(raw), { username });
    });

    bot.on('whisper', (username, message) => {
      const line = `[whisper] <${username}> ${message}`;
      appendFile(LOG_FILE, `${new Date().toISOString()} ${line}\n`).catch(() => {});
      bus.safeEmit('chat', { username, message: `(whisper) ${message}`, kind: 'player', raw: line });
    });
  },
};
