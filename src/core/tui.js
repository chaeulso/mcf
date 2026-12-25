import blessed from 'blessed';
import { setLogSink, captureConsole } from './logger.js';

const TAGS = {
  debug: '{gray-fg}·{/}',
  info: '{cyan-fg}·{/}',
  warn: '{yellow-fg}!{/}',
  error: '{red-fg}✗{/}',
};

const esc = (s) => String(s).replace(/[{}]/g, (m) => (m === '{' ? '{open}' : '{close}'));
const fmtPos = (p) => (p ? `${Math.floor(p.x)}, ${Math.floor(p.y)}, ${Math.floor(p.z)}` : '—');

export function startTui(app, { onQuit } = {}) {
  captureConsole(app.logger);

  const screen = blessed.screen({
    smartCSR: true,
    title: 'MCF Bot',
    fullUnicode: true,
  });

  // coalesce renders to avoid flicker / cursor jumping
  let renderPending = false;
  const refresh = () => {
    if (renderPending) return;
    renderPending = true;
    setImmediate(() => {
      renderPending = false;
      screen.render();
    });
  };

  // ── header ─────────────────────────────────────────────────
  const header = blessed.box({
    top: 0, left: 0, width: '100%', height: 1,
    tags: true,
    style: { fg: 'white', bg: 'blue' },
    content: ' MCF BOT',
  });

  // ── system log ─────────────────────────────────────────────
  const logBox = blessed.log({
    top: 2, left: 0, right: 34, height: '38%',
    tags: true, scrollable: true, alwaysScroll: true,
    mouse: true, keys: true, vi: true,
    scrollbar: { ch: '▊', style: { fg: 'blue' } },
    padding: { left: 2, right: 2 },
    style: { fg: 'white', bg: 'black' },
    label: ' {bold}{gray-fg}LOG{/} ',
    border: { type: 'line', fg: '#1f2937' },
  });

  // ── player chat ────────────────────────────────────────────
  const chatBox = blessed.log({
    top: '38%+2', left: 0, right: 34, bottom: 5,
    tags: true, scrollable: true, alwaysScroll: true,
    mouse: true, keys: true, vi: true,
    scrollbar: { ch: '▊', style: { fg: 'cyan' } },
    padding: { left: 2, right: 2 },
    style: { fg: 'white', bg: 'black' },
    label: ' {bold}{cyan-fg}CHAT{/} ',
    border: { type: 'line', fg: '#1f2937' },
  });

  // ── sidebar ────────────────────────────────────────────────
  const side = blessed.box({
    top: 2, left: '100%-34', width: 34, bottom: 5,
    tags: true, scrollable: true, alwaysScroll: true,
    padding: { left: 2, right: 1 },
    style: { fg: 'white', bg: 'black' },
    label: ' {bold}{gray-fg}ONLINE{/} ',
    border: { type: 'line', fg: '#1f2937' },
  });

  // ── divider + input ────────────────────────────────────────
  const divider = blessed.box({
    bottom: 4, left: 0, width: '100%', height: 1,
    style: { fg: '#1f2937', bg: 'black' },
    content: '─'.repeat(500),
  });

  const prompt = blessed.box({
    bottom: 2, left: 1, width: 2, height: 1,
    tags: true,
    style: { fg: 'green', bg: 'black' },
    content: '❯',
  });

  const input = blessed.textbox({
    bottom: 2, left: 3, width: '100%-4', height: 1,
    inputOnFocus: true,
    style: { fg: 'white', bg: 'black', focus: { fg: 'white', bg: 'black' } },
  });

  const hint = blessed.box({
    bottom: 0, left: 0, width: '100%', height: 1,
    tags: true,
    style: { fg: 'gray', bg: 'black' },
    content: ' {gray-fg}Enter kirim · /cmd bot · !/cmd ke server · ↑↓ history · PgUp/PgDn scroll · Ctrl+L clear · Ctrl+Q quit{/}',
  });

  screen.append(header);
  screen.append(logBox);
  screen.append(chatBox);
  screen.append(side);
  screen.append(divider);
  screen.append(prompt);
  screen.append(input);
  screen.append(hint);

  // ── log capture ────────────────────────────────────────────
  setLogSink((lvl, scope, text, time) => {
    logBox.log(`{gray-fg}${time}{/} ${TAGS[lvl] ?? ''} ${esc(text)}`);
    refresh();
  });

  app.bus.on('chat', ({ username, message, kind }) => {
    if (kind === 'player' || username) {
      chatBox.log(`{cyan-fg}{bold}${esc(username)}{/bold}{/} {gray-fg}›{/} {white-fg}${esc(message)}{/}`);
    } else {
      chatBox.log(`{gray-fg}▸{/} {white-fg}${esc(message)}{/}`);
    }
    refresh();
  });

  // ── live header + sidebar ──────────────────────────────────
  let lastHeader = '';
  let lastSide = '';

  const updateStatus = () => {
    const bot = app.bot;
    let h;
    let s;

    if (!bot || !bot.entity) {
      h = ' {bold}MCF BOT{/bold}  {yellow-fg}●{/} {gray-fg}menghubungkan…{/}';
      s = '\n{gray-fg}Menunggu koneksi…{/}';
    } else {
      const p = bot.entity.position;
      const hp = Math.max(0, Math.round(bot.health));
      const hpColor = hp > 12 ? 'green' : hp > 6 ? 'yellow' : 'red';
      const players = Object.keys(bot.players || {});
      const ping = bot.player?.ping;
      h =
        ` {bold}MCF BOT{/bold}  {green-fg}●{/} {bold}${bot.username}{/}` +
        `   {${hpColor}-fg}❤ ${hp}{/}  {yellow-fg}🍖 ${bot.food}{/}` +
        `   {gray-fg}pos{/} ${fmtPos(p)}` +
        `   {gray-fg}dim{/} ${bot.game.dimension}` +
        `   {gray-fg}pemain{/} ${players.length}` +
        (ping !== undefined && ping !== null ? `  {gray-fg}ping{/} ${ping}ms` : '');
      s = '\n' + players
        .map((name) => {
          const pl = bot.players[name];
          const me = name === bot.username ? ' {cyan-fg}(bot){/}' : '';
          const ms = pl.ping ? ` {gray-fg}${pl.ping}ms{/}` : '';
          return ` {white-fg}• ${esc(name)}{/}${me}${ms}`;
        })
        .join('\n');
    }

    if (h !== lastHeader) { header.setContent(h); lastHeader = h; }
    if (s !== lastSide) { side.setContent(s); lastSide = s; }
    refresh();
  };

  const timer = setInterval(updateStatus, 1000);
  updateStatus();
  app.bus.on('spawn', updateStatus);
  app.bus.on('reload', updateStatus);

  // ── input ──────────────────────────────────────────────────
  let history = [];
  let histIndex = -1;

  const feedback = (msg) => {
    logBox.log(`{green-fg}❯{/} ${esc(msg)}`);
    refresh();
  };

  const submit = async (value) => {
    const text = value.trim();
    if (!text) return;

    history.push(text);
    if (history.length > 100) history = history.slice(-100);
    histIndex = -1;

    const bot = app.bot;
    if (!bot || !bot.entity) {
      feedback('{red-fg}Belum terhubung ke server.{/}');
    } else if (text.startsWith('/')) {
      await app.commands.dispatch({ type: 'console', username: 'tui', reply: feedback }, text);
    } else if (text.startsWith('!')) {
      bot.chat(text.slice(1));
      feedback(`server ← ${text.slice(1)}`);
    } else {
      bot.chat(text);
      chatBox.log(`{green-fg}{bold}you{/bold} ›{/} {white-fg}${esc(text)}{/}`);
      refresh();
    }
  };

  input.on('submit', async (value) => {
    await submit(value);
    input.clearValue();
    input.focus();
    refresh();
  });

  input.key(['up'], () => {
    if (!history.length) return;
    histIndex = histIndex <= 0 ? history.length - 1 : histIndex - 1;
    input.setValue(history[histIndex]);
    refresh();
  });
  input.key(['down'], () => {
    if (!history.length) return;
    histIndex = histIndex >= history.length - 1 ? 0 : histIndex + 1;
    input.setValue(history[histIndex]);
    refresh();
  });

  let quitting = false;
  const quit = () => {
    if (quitting) return;
    quitting = true;
    clearInterval(timer);
    try { app.stop(); } catch { /* ignore */ }
    try { process.stdout.write('\x1b[?25h\x1b[?1049l'); } catch { /* ignore */ }
    try { process.kill(process.pid, 'SIGKILL'); } catch { /* ignore */ }
  };

  screen.key(['C-q', 'C-c', 'S-q'], quit);
  input.key(['C-q', 'C-c'], quit);
  process.once('SIGINT', quit);
  process.once('SIGTERM', quit);

  screen.key(['C-l'], () => {
    logBox.setContent('');
    chatBox.setContent('');
    refresh();
  });

  input.focus();
  refresh();

  return { screen };
}
