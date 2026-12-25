import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { App } from './core/app.js';
import { startTui } from './core/tui.js';
import { startHotReload } from './core/hotreload.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = new App();
const useTui = process.stdout.isTTY && !process.argv.includes('--no-tui');

function shutdown() {
  app.logger.info('shutting down ...');
  return app.stop();
}

if (useTui) startTui(app, { onQuit: shutdown });
else {
  process.on('SIGINT', async () => {
    await shutdown();
    process.exit(0);
  });
}

startHotReload(app, __dirname);

process.on('unhandledRejection', (err) => app.logger.error('unhandledRejection:', err));

app.start().catch((err) => {
  app.logger.error('fatal:', err);
  if (!useTui) process.exit(1);
});
