const LOGIN_OK = /(successfully logged in|already logged in|you are logged in|berhasil login|login berhasil)/i;

export default {
  name: 'serverSwitch',

  init(ctx) {
    const { bot, config, logger, bus } = ctx;
    const target = config.bot.switchServer;
    const delay = config.bot.switchDelayMs;

    let switched = false;
    let timer = null;

    const go = (reason) => {
      if (switched) return;
      switched = true;
      logger.info(`login ok (${reason}) → menunggu ${delay}ms sebelum /server ${target}`);
      timer = setTimeout(() => {
        timer = null;
        if (!bot.entity) return;
        logger.info(`mengirim /server ${target}`);
        bot.chat(`/server ${target}`);
      }, delay);
    };

    bot.on('messagestr', (msg) => {
      if (LOGIN_OK.test(String(msg))) go('login message');
    });

    // Fallback: if the server never sends a login confirmation message,
    // assume success once we have spawned and no login prompt arrived.
    const fallback = setTimeout(() => {
      if (!switched && bot.entity) go('spawn fallback');
    }, Math.max(4000, delay - 3000));

    bus.once('spawn', () => logger.debug('serverSwitch attached'));

    // Cleanup per connection (module is re-initialized on reconnect).
    ctx.app.bus.once('end', () => {
      clearTimeout(timer);
      clearTimeout(fallback);
    });

    this._cleanup = () => {
      clearTimeout(timer);
      clearTimeout(fallback);
    };
  },

  dispose() {
    if (this._cleanup) this._cleanup();
  },
};
