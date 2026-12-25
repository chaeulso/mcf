import { readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

// Loads every module in src/modules, sorted by name.
export async function loadModules(dir, logger, { bust = false } = {}) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = entries
    .filter((e) => e.isFile() && e.name.endsWith('.js') && !e.name.startsWith('_'))
    .map((e) => e.name)
    .sort();

  const modules = [];
  for (const file of files) {
    const full = path.join(dir, file);
    try {
      const url = pathToFileURL(full).href + (bust ? `?t=${Date.now()}-${Math.random()}` : '');
      const mod = await import(url);
      const def = mod.default;
      if (!def || typeof def.init !== 'function') {
        logger.warn(`module ${file} has no default export with init()`);
        continue;
      }
      modules.push({ ...def, name: def.name || file.replace(/\.js$/, '') });
    } catch (err) {
      logger.error(`failed to load module ${file}:`, err);
    }
  }
  return modules;
}

export async function initModules(modules, ctx, logger) {
  const active = [];
  for (const mod of modules) {
    try {
      await mod.init(ctx);
      active.push(mod);
      logger.debug(`module loaded: ${mod.name}`);
    } catch (err) {
      logger.error(`module ${mod.name} failed to init:`, err);
    }
  }
  return active;
}

export async function disposeModules(active, logger) {
  for (const mod of [...active].reverse()) {
    try {
      if (typeof mod.dispose === 'function') await mod.dispose();
    } catch (err) {
      logger.warn(`module ${mod.name} dispose failed:`, err);
    }
  }
}
