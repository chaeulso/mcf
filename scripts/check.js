import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve(process.cwd(), 'src');
async function walk(dir) {
  const files = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) files.push(...(await walk(full)));
    else if (e.name.endsWith('.js')) files.push(full);
  }
  return files;
}
let ok = true;
for (const file of await walk(root)) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    console.log('ok', path.relative(process.cwd(), file));
  } catch (err) {
    ok = false;
    console.error('FAIL', file, err.stderr?.toString());
  }
}
process.exit(ok ? 0 : 1);
