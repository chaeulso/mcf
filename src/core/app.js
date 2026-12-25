import mineflayer from 'mineflayer';
import mcData from 'minecraft-data';
import { createLogger } from './logger.js';
import { Bus } from './bus.js';
import { CommandRegistry, consoleSource } from './commands.js';
import { loadModules, initModules, disposeModules } from './modules.js';
import { config } from '../config.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MODULES_DIR = path.resolve(__dirname, '../modules');

export class App {
  constructor() {
    this.logger = createLogger(config.logLevel);
    this.bus = new Bus(this.logger);
    this.moduleBus = new Bus(this.logger);
    this.moduleBus.forwardTo = this.bus;
    this.commands = new CommandRegistry({
      prefix: config.bot.prefix,
      owners: config.bot.owners,
      logger: this.logger,
    });
    this.modules = [];
    this.active = [];
    this.bot = null;
    this.stopping = false;
    this.reconnectTimer = null;
    this.registerCoreCommands();
  }

  registerCoreCommands() {
    this.commands.register('help', {
      description: 'Show available commands',
      handler: (src) => {
        const lines = this.commands
          .list()
          .map((c) => `${this.commands.prefix}${c.name}${c.usage ? ' ' + c.usage : ''} - ${c.description}`);
        src.reply(lines.join(' | '));
      },
    });
    this.commands.register('status', {
      description: 'Show bot status',
      handler: (src, args) => {
        if (args[0]) return src.reply(this.describePlayer(args[0]));
        const b = this.bot;
        if (!b || !b.entity) return src.reply('Bot belum siap.');
        src.reply(
          `health=${Math.round(b.health)} food=${b.food} pos=${fmtPos(b.entity.position)} ` +
            `dim=${b.game.dimension} players=${Object.keys(b.players).length}`
        );
      },
    });
    this.commands.register('quit', {
      description: 'Stop the bot process',
      ownerOnly: true,
      handler: (src) => {
        src.reply('Bye!');
        this.stop().then(() => process.exit(0));
      },
    });
  }

  describePlayer(username) {
    const p = this.bot?.players?.[username];
    if (!p) return `Player ${username} tidak ditemukan.`;
    if (!p.entity) return `${username} sedang tidak terlihat.`;
    return `${username} pos=${fmtPos(p.entity.position)} health=${Math.round(p.health ?? 0)}`;
  }

  async start() {
    this.modules = await loadModules(MODULES_DIR, this.logger.child('loader'));
    this.logger.info(`loaded ${this.modules.length} module(s)`);
    await this.connect();
  }

  async connect() {
    if (this.stopping) return;
    this.logger.info(`connecting to ${config.server.host}:${config.server.port} ...`);

    const bot = mineflayer.createBot({
      host: config.server.host,
      port: config.server.port,
      username: config.server.username,
      password: config.server.password,
      auth: config.server.auth,
      // version omitted => auto-detect from server
      ...(config.server.version ? { version: config.server.version } : {}),
      checkTimeoutInterval: config.server.connectTimeout,
    });
    this.bot = bot;
    await this.attach(bot);
  }

  async attach(bot) {
    const logger = this.logger.child('bot');
    let ended = false;
    let spawned = false;

    const finish = (reason) => {
      if (ended) return;
      ended = true;
      clearTimeout(connectTimer);
      if (this.bot !== bot) return;
      logger.warn(`disconnected: ${reason}`);
      this.bus.safeEmit('end', reason);
      this.onDisconnect();
    };

    const connectTimer = setTimeout(() => {
      if (spawned || ended) return;
      logger.warn(`connection timed out after ${config.server.connectTimeout}ms, retrying ...`);
      try { bot.quit(); } catch { /* ignore */ }
      finish('timeout');
    }, config.server.connectTimeout);

    bot.on('spawn', () => {
      spawned = true;
      clearTimeout(connectTimer);
      logger.info(`spawned as ${bot.username} at ${fmtPos(bot.entity.position)}`);
      this.bus.safeEmit('spawn', bot);
    });

    bot.on('kicked', (reason) => {
      logger.warn('kicked:', typeof reason === 'string' ? reason : JSON.stringify(reason));
    });
    bot.on('error', (err) => {
      logger.error('error:', err.message);
      // Some failures never emit "end"; make sure reconnect still runs.
      setTimeout(() => {
        if (!ended) {
          try { bot.quit(); } catch { /* ignore */ }
          finish(`error: ${err.message}`);
        }
      }, 500);
    });
    bot.on('end', (reason) => finish(reason || 'end'));

    bot.once('login', async () => {
      if (ended) return;
      const ctx = this.makeContext(bot, logger);
      this.active = await initModules(this.modules, ctx, logger);
      logger.info('modules initialized');
      this.bus.safeEmit('ready', bot);
    });
  }

  makeContext(bot, logger) {
    const app = this;
    return {
      bot,
      app,
      logger,
      bus: this.moduleBus,
      commands: this.commands,
      config,
      mcData: mcData(bot.version),
      reply: {
        chat: (msg) => bot.chat(String(msg)),
        whisper: (user, msg) => bot.whisper(user, String(msg)),
      },
      source: () => consoleSource(bot),
    };
  }

  async onDisconnect() {
    if (this.stopping) return;
    await disposeModules(this.active, this.logger);
    this.active = [];
    this.moduleBus.removeAllListeners();
    const delay = config.bot.reconnectDelayMs;
    this.logger.info(`reconnecting in ${delay}ms ...`);
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => this.connect().catch((e) => this.logger.error(e)), delay);
  }

  async reloadModules() {
    await disposeModules(this.active, this.logger);
    this.active = [];
    this.moduleBus.removeAllListeners();

    this.commands = new CommandRegistry({
      prefix: config.bot.prefix,
      owners: config.bot.owners,
      logger: this.logger,
    });
    this.registerCoreCommands();

    this.modules = await loadModules(MODULES_DIR, this.logger.child('loader'), { bust: true });
    if (this.bot && this.bot.entity) {
      const ctx = this.makeContext(this.bot, this.logger.child('bot'));
      this.active = await initModules(this.modules, ctx, this.logger.child('loader'));
    }
    this.logger.info('auto-update: modul dimuat ulang tanpa restart');
    this.bus.safeEmit('reload');
  }

  async stop() {
    this.stopping = true;
    clearTimeout(this.reconnectTimer);
    await disposeModules(this.active, this.logger);
    this.active = [];
    this.moduleBus.removeAllListeners();
    if (this.bot) this.bot.quit();
  }
}

export function fmtPos(p) {
  if (!p) return 'n/a';
  return `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`;
}
