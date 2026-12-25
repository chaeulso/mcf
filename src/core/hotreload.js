import { watch } from 'node:fs';
import path from 'node:path';

// Watches src/ and reloads modules while the bot stays connected.
export function startHotReload(app, srcDir) {
  const logger = app.logger.child('reload');
  let timer = null;
  let watcher;

  const trigger = (file) => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        logger.info(`perubahan terdeteksi (${file || 'file'})`);
        await app.reloadModules();
      } catch (err) {
        logger.error('reload gagal:', err);
      }
    }, 600);
  };

  try {
    watcher = watch(srcDir, { recursive: true }, (_event, filename) => {
      if (!filename || !filename.endsWith('.js')) return;
      trigger(filename);
    });
    watcher.on('error', (err) => logger.warn('watcher error:', err.message));
    logger.debug('auto-update aktif (src/*.js)');
  } catch (err) {
    logger.warn('auto-update tidak tersedia:', err.message);
  }

  return () => {
    clearTimeout(timer);
    watcher?.close();
  };
}
