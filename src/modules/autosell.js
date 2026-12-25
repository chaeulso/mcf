import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import Vec3 from 'vec3';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const TOTALS_FILE = path.join(DATA_DIR, 'sold.json');

const ITEM = 'diamond';
const REACH = 5.5;
const CLICK_GAP_MS = 60; // jeda antar klik supaya tidak dianggap spam
const FAST_GAP_MS = 30; // jeda antar shift+klik saat mengambil
const SETTLE_MS = 300; // waktu untuk koreksi dari server setelah satu rombongan klik
const POLL_MS = 150; // seberapa sering container yang terbuka dicek isinya
const PARTIAL_AFTER_MS = 2000; // tumpukan < 64 diambil kalau tidak ada yang penuh selama ini
const MAX_FAILS = 3;
const EMPTY = /^(air|cave_air|void_air|water|lava)$/;
const FACE_DIR = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];

const strip = (text) => String(text ?? '').replace(/§./g, '');

// "4608.0", "4,608.50", "1.234.567", "1.2E7" → angka
function parseAmount(raw) {
  let s = String(raw);
  const dots = (s.match(/\./g) || []).length;
  const commas = (s.match(/,/g) || []).length;
  if (dots && commas) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (dots > 1) s = s.replace(/\./g, '');
  else if (commas) s = commas === 1 && !/,\d{3}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '');
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Pesan asli server: "Shop » Items sold! You sold Diamond for $4608.0.  [Hover for Receipt]".
// Angka harus berakhir dengan digit, supaya titik penutup kalimat tidak ikut terbaca.
export function parseSale(text) {
  const m = strip(text).match(/\b(?:you sold|terjual|berhasil menjual)\b.*?\$\s?(\d(?:[\d.,]*\d)?(?:E\d+)?)/i);
  return m ? parseAmount(m[1]) : null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

class Fatal extends Error {}

export default {
  name: 'autosell',

  async init(ctx) {
    const { bot, commands, logger } = ctx;

    let totals = { money: 0, diamonds: 0, runs: 0, last: 0, lastAt: 0 };
    try {
      totals = { ...totals, ...JSON.parse(await readFile(TOTALS_FILE, 'utf8')) };
    } catch { /* first run */ }

    const saveTotals = async () => {
      try {
        await mkdir(DATA_DIR, { recursive: true });
        await writeFile(TOTALS_FILE, JSON.stringify(totals, null, 2));
      } catch (err) {
        logger.warn('gagal menyimpan data/sold.json:', err.message);
      }
    };

    // ── State loop ──
    let run = null; // loop yang aktif; null = berhenti
    let phase = 'Berhenti';
    let error = '';
    let session = { money: 0, diamonds: 0, runs: 0, since: 0 };

    const live = (me) => run === me && !me.stop;
    // Tidur yang langsung selesai kalau dihentikan.
    const nap = async (me, ms) => {
      const end = Date.now() + ms;
      while (live(me) && Date.now() < end) await sleep(Math.min(200, end - Date.now()));
    };

    // ── Container ──
    const lookedAt = () => {
      const { yaw, pitch, position, eyeHeight } = bot.entity;
      const cp = Math.cos(pitch);
      const dir = new Vec3(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
      // Bukan bot.blockAtCursor: fungsi itu mengembalikan null saat yaw/pitch tepat 0.
      return bot.world.raycast(position.offset(0, eyeHeight ?? 1.62, 0), dir, REACH);
    };

    // Block apa pun boleh (mesin Slimefun bisa berupa kepala, kaca, dll.): yang dilihat bot,
    // atau block di bawah kakinya kalau tidak ada yang dilihat.
    const findBlock = () => {
      const block = lookedAt() || bot.blockAt(bot.entity.position.offset(0, -0.2, 0).floored());
      return block && !EMPTY.test(block.name) ? block : null;
    };

    const waitForWindow = (ms) => {
      let cancel;
      const promise = new Promise((resolve) => {
        const done = (win) => { clearTimeout(t); bot.off('windowOpen', done); resolve(win); };
        const t = setTimeout(() => done(null), ms);
        bot.on('windowOpen', done);
        cancel = () => done(null);
      });
      return { promise, cancel };
    };

    const openContainer = async (pos) => {
      const block = bot.blockAt(pos);
      if (!block || EMPTY.test(block.name)) throw new Fatal('Block sudah tidak ada di tempatnya');
      const middle = pos.offset(0.5, 0.5, 0.5);
      const eye = bot.entity.position.offset(0, bot.entity.eyeHeight ?? 1.62, 0);
      if (eye.distanceTo(middle) > REACH) throw new Fatal('Bot terlalu jauh dari block');
      await bot.lookAt(middle, true);
      await sleep(120);
      const hit = lookedAt();
      const same = hit && hit.position.equals(pos);
      const wait = waitForWindow(5000);
      const face = new Vec3(...FACE_DIR[same ? hit.face ?? 1 : 1]);
      Promise.resolve(bot.activateBlock(block, face, same ? hit.intersect?.minus(pos) : undefined)).catch(wait.cancel);
      const win = await wait.promise;
      if (!win) throw new Fatal(`Tidak ada container yang terbuka dari ${block.name}`);
      return win;
    };

    // ── Memindahkan item ──
    // Diamond dengan nama khusus (kunci crate, item event) tidak disentuh.
    const isDiamond = (it) => {
      if (it?.name !== ITEM) return false;
      try { return !it.customName; } catch { return true; }
    };
    const diamondsIn = (win, start, end) => win.slots.slice(start, end).filter(isDiamond);
    const sum = (items) => items.reduce((n, it) => n + it.count, 0);
    const bagCount = () => sum(diamondsIn(bot.inventory, bot.inventory.inventoryStart, bot.inventory.inventoryEnd));

    // Penuh = tidak ada slot kosong dan semua tumpukan diamond sudah 64.
    // Selama container terbuka, isi tas yang benar ada di window itu, bukan di bot.inventory.
    const isFull = (win) => {
      const { inventoryStart: a, inventoryEnd: b } = win;
      return win.firstEmptySlotRange(a, b) === null && !diamondsIn(win, a, b).some((it) => it.count < it.stackSize);
    };
    const held = (win) => sum(diamondsIn(win, win.inventoryStart, win.inventoryEnd));

    const click = async (win, slot) => {
      if (bot.currentWindow !== win) throw new Error('Container tertutup');
      await bot.clickWindow(slot, 0, 0);
      await sleep(CLICK_GAP_MS);
    };
    // Memindahkan satu tumpukan; false kalau tujuan sudah penuh (sisanya dikembalikan).
    const moveStack = async (win, from, start, end) => {
      const target = () => {
        for (let i = start; i < end; i += 1) if (isDiamond(win.slots[i]) && win.slots[i].count < win.slots[i].stackSize) return i;
        return win.firstEmptySlotRange(start, end);
      };
      if (target() === null) return false;
      await click(win, from);
      for (let i = 0; i < 40 && win.selectedItem; i += 1) {
        const to = target();
        if (to === null) { await click(win, from); return false; }
        await click(win, to);
      }
      return true;
    };
    // Item yang masih di kursor akan jatuh ke tanah kalau window ditutup, jadi dikembalikan dulu.
    const closeWindow = async (win) => {
      if (!win || bot.currentWindow !== win) return;
      if (win.selectedItem) {
        const free = win.firstEmptySlotRange(win.inventoryStart, win.inventoryEnd) ?? win.firstEmptySlotRange(0, win.inventoryStart);
        if (free !== null) await click(win, free).catch(() => {});
      }
      await bot.closeWindow(win);
    };

    // ── Satu putaran ──
    // Membuka container sekali, lalu terus mengambil sampai tas penuh. Kalau kosong, container dibiarkan
    // terbuka dan ditunggu terisi lagi. Keluar lebih awal hanya kalau dihentikan atau bot perlu makan.
    const collect = async (me) => {
      phase = 'Membuka container';
      const before = bagCount();
      const opened = Date.now();
      const win = await openContainer(me.pos);
      const mine = () => live(me) && bot.currentWindow === win;
      let lastTake = 0;
      let lastHeld = null;
      let misses = 0;
      let clicked = 0;
      try {
        while (mine() && !isFull(win) && !bot.autoeat?.wants()) {
          const found = win.slots.slice(0, win.inventoryStart).map((it, i) => ({ it, i })).filter((s) => isDiamond(s.it));
          let picks = found.filter((s) => s.it.count >= s.it.stackSize);
          if (!picks.length && Date.now() - lastTake > PARTIAL_AFTER_MS) picks = found;
          if (!picks.length) {
            const { inventoryStart: a, inventoryEnd: b } = win;
            phase = `Menunggu diamond terisi (tas ${win.slots.slice(a, b).filter(Boolean).length}/${b - a} slot)`;
            await sleep(POLL_MS);
            continue;
          }
          // Jumlah di tas tidak naik sejak rombongan sebelumnya = klik ditolak server.
          const now = held(win);
          if (lastHeld !== null && now <= lastHeld) {
            if (!me.slow) me.slow = true; // sebagian menu menolak shift+klik; coba klik biasa
            else if ((misses += 1) >= 2) throw new Error('Diamond tidak bisa diambil dari container ini');
          } else misses = 0;
          lastHeld = now;
          phase = `Mengambil diamond (${now} di tas)`;
          for (const { i } of picks) {
            if (!mine() || isFull(win)) break;
            if (!isDiamond(win.slots[i])) continue;
            clicked += 1;
            if (me.slow) await moveStack(win, i, win.inventoryStart, win.inventoryEnd);
            else { await bot.clickWindow(i, 0, 1); await sleep(FAST_GAP_MS); }
          }
          await sleep(SETTLE_MS);
          lastTake = Date.now();
        }
        if (live(me) && bot.currentWindow !== win && Date.now() - opened < 3000) throw new Error('Container langsung tertutup lagi');
      } finally {
        await closeWindow(win);
      }
      await sleep(400);
      if (live(me) && clicked && bagCount() <= before) throw new Error('Diamond tidak bisa diambil dari container ini');
    };

    const sell = async (me) => {
      const before = bagCount();
      let earned = 0;
      let heard = false;
      // Hanya pesan dari server; pesan pemain punya pengirim.
      const onMessage = (text, _position, _msg, sender) => {
        const n = sender ? null : parseSale(text);
        if (n) { earned += n; heard = true; }
      };
      bot.on('messagestr', onMessage);
      try {
        phase = 'Membuka /sellgui';
        const wait = waitForWindow(6000);
        bot.chat('/sellgui');
        const gui = await wait.promise;
        if (!gui) throw new Error('GUI /sellgui tidak terbuka');
        try {
          for (let guard = 0; guard < 60; guard += 1) {
            const slot = gui.slots.findIndex((it, i) => i >= gui.inventoryStart && i < gui.inventoryEnd && isDiamond(it));
            if (slot === -1) break;
            phase = `Memasukkan diamond (sisa ${sum(diamondsIn(gui, gui.inventoryStart, gui.inventoryEnd))})`;
            if (!await moveStack(gui, slot, 0, gui.inventoryStart)) break;
          }
        } finally {
          await closeWindow(gui); // menutup GUI = menjual
        }
        phase = 'Menunggu hasil penjualan';
        for (let i = 0; i < 25 && !heard; i += 1) await sleep(200);
        await sleep(500);
      } finally {
        bot.off('messagestr', onMessage);
      }
      const sold = before - bagCount();
      if (sold <= 0) throw new Error('Server tidak menerima diamond');
      for (const t of [totals, session]) { t.money += earned; t.diamonds += sold; t.runs += 1; }
      totals.last = earned;
      totals.lastAt = Date.now();
      await saveTotals();
      logger.info(`Autosell: ${sold} diamond ${heard ? money(earned) : '(nominal tidak terbaca)'} | total ${money(totals.money)}`);
      return sold;
    };

    const loop = async (me) => {
      let fails = 0;
      while (live(me)) {
        try {
          await bot.autoeat?.check(); // aman: tidak ada container terbuka di titik ini
          if (!live(me)) break;
          // Tas dipenuhi dulu, baru dijual.
          if (!isFull(bot.inventory)) {
            await collect(me);
            if (!live(me)) break;
            if (!isFull(bot.inventory)) { await nap(me, 300); continue; }
          }
          if (!bagCount()) throw new Fatal('Tas penuh barang lain, tidak ada diamond untuk dijual');
          await sell(me);
          fails = 0;
          error = '';
          await nap(me, 800);
        } catch (err) {
          fails += 1;
          error = err.message;
          logger.warn(`Autosell: ${err.message} (${fails}/${MAX_FAILS})`);
          if (err instanceof Fatal || fails >= MAX_FAILS || !bot.entity) break;
          phase = 'Mencoba lagi';
          await nap(me, 3000 * fails);
        }
      }
      if (run === me) { run = null; phase = 'Berhenti'; }
      me.done(error);
    };

    const start = () => {
      if (run) throw new Error('Autosell sudah berjalan');
      if (!bot.entity) throw new Error('Bot belum siap');
      if (bot.autoeat?.status().eating) throw new Error('Bot sedang makan, coba lagi sebentar');
      const block = findBlock();
      if (!block) throw new Error('Tidak ada block di depan atau di bawah bot');
      bot.pathfinder?.setGoal(null);
      bot.setControlState('sneak', false); // sambil jongkok, klik kanan tidak membuka peti
      const me = { pos: block.position.clone(), name: block.name, slow: false, stop: false };
      const finished = new Promise((r) => { me.done = r; });
      run = me;
      error = '';
      session = { money: 0, diamonds: 0, runs: 0, since: Date.now() };
      // Kalau ada window terbuka, tutup dulu supaya container dibuka dari awal.
      Promise.resolve(bot.currentWindow && closeWindow(bot.currentWindow)).catch(() => {}).then(() => loop(me));
      return { name: me.name, pos: me.pos, finished };
    };
    const stop = () => {
      if (!run) return false;
      run.stop = true;
      phase = 'Menyelesaikan langkah terakhir';
      return true;
    };
    const status = () => ({
      running: Boolean(run),
      stopping: Boolean(run?.stop),
      phase,
      error,
      container: run ? { name: run.name, x: run.pos.x, y: run.pos.y, z: run.pos.z } : null,
      session: { ...session },
      total: { ...totals },
    });

    // Dipakai halaman web (modul visual).
    bot.autosell = { start, stop, status };
    this._stop = stop;

    const summary = (t) => `${money(t.money)} dari ${t.diamonds} diamond (${t.runs}x jual)`;

    commands.register('autosell', {
      description: 'Loop: klik kanan block yang dilihat, ambil diamond dari container-nya sampai tas penuh, jual lewat /sellgui, ulangi sampai dihentikan',
      usage: '[stop|status]',
      handler: (src, [arg]) => {
        const a = String(arg || '').toLowerCase();
        if (a === 'stop') return src.reply(stop() ? 'Autosell dihentikan setelah langkah ini.' : 'Autosell tidak sedang berjalan.');
        if (a === 'status') return src.reply(`Autosell: ${phase}${error ? ` (${error})` : ''} | sesi ${summary(session)} | total ${summary(totals)}`);
        if (a) return src.reply('Format: autosell [stop|status]');
        try {
          const { name, pos, finished } = start();
          src.reply(`Autosell mulai: ${name} @ ${pos.x}, ${pos.y}, ${pos.z}. Hentikan dengan autosell stop.`);
          finished.then((err) => src.reply(`Autosell berhenti${err ? `: ${err}` : ''}. Sesi ini ${summary(session)}.`));
        } catch (err) {
          src.reply(`${err.message}.`);
        }
      },
    });

    commands.register('totalsold', {
      description: 'Lihat total hasil penjualan',
      usage: '[reset]',
      handler: (src, args) => {
        if (args[0] === 'reset') {
          totals = { money: 0, diamonds: 0, runs: 0, last: 0, lastAt: 0 };
          saveTotals();
          return src.reply('Total sold direset.');
        }
        src.reply(`Total sold: ${summary(totals)} | terakhir ${money(totals.last)}`);
      },
    });
  },

  dispose() {
    this._stop?.();
  },
};
