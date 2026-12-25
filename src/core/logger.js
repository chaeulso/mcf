const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };
const COLORS = { debug: '\x1b[90m', info: '\x1b[36m', warn: '\x1b[33m', error: '\x1b[31m', reset: '\x1b[0m' };

function ts() {
  return new Date().toISOString().slice(11, 23);
}

const NOISE = [
  /Mineflayer detected that you are using a deprecated event/i,
  /physicTick/i,
  /\[DEPRECATION\]/i,
];

let sink = null;
let loggerFns = null;

// TUI (or any consumer) can capture log lines instead of printing to stdout.
export function setLogSink(fn) {
  sink = fn;
}

function stringify(a) {
  if (a instanceof Error) return a.stack || a.message;
  if (typeof a === 'string') return a;
  try { return JSON.stringify(a); } catch { return String(a); }
}

export function createLogger(level = 'info', scope = 'bot') {
  const threshold = LEVELS[level] ?? LEVELS.info;

  const emit = (lvl, args) => {
    if (LEVELS[lvl] < threshold) return;
    const time = ts();
    if (sink) {
      const text = args.map(stringify).join(' ');
      sink(lvl, scope, text, time);
      return;
    }
    const line = `${COLORS[lvl]}[${time}] ${lvl.toUpperCase().padEnd(5)} ${scope}${COLORS.reset}`;
    const out = lvl === 'error' ? console.error : console.log;
    out(line, ...args);
  };

  const logger = {
    debug: (...a) => emit('debug', a),
    info: (...a) => emit('info', a),
    warn: (...a) => emit('warn', a),
    error: (...a) => emit('error', a),
    child: (childScope) => createLogger(level, `${scope}:${childScope}`),
  };
  if (scope === 'bot' && !loggerFns) loggerFns = logger;
  return logger;
}

// Suppress known noisy dependency output (e.g. mineflayer deprecation warnings)
// without hijacking stdout, so the terminal UI keeps receiving key input.
export function captureConsole() {
  for (const method of ['log', 'info', 'warn', 'error']) {
    const orig = console[method].bind(console);
    console[method] = (...args) => {
      const text = args.map(stringify).join(' ');
      if (NOISE.some((re) => re.test(text))) return;
      orig(...args);
    };
  }
}
