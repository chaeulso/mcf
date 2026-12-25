export default {
  name: 'autologin',

  init(ctx) {
    const { bot, config, logger } = ctx;
    const { loginCommand, loginPassword } = config.server;

    if (!loginPassword) {
      logger.warn('MC_LOGIN_PASSWORD kosong; auto-login dilewati.');
      return;
    }

    let attempts = 0;
    let lastAttempt = 0;

    const login = (reason) => {
      const now = Date.now();
      if (now - lastAttempt < 3000 || attempts >= 5) return;
      lastAttempt = now;
      attempts += 1;
      logger.info(`auto-login (${reason}), percobaan ${attempts}`);
      bot.chat(`/${loginCommand} ${loginPassword}`);
    };

    bot.once('spawn', () => setTimeout(() => login('spawn'), 1200));

    // Server sends a message asking to login again if session resets/limbo.
    bot.on('messagestr', (msg) => {
      const text = String(msg).toLowerCase();
      if (text.includes('/login') || text.includes('please login') || text.includes('not logged in')) {
        login('prompt');
      }
    });

    bot.on('messagestr', (msg) => {
      const text = String(msg).toLowerCase();
      if (text.includes('successfully logged in') || text.includes('berhasil login')) {
        logger.info('login berhasil');
      }
    });
  },
};
