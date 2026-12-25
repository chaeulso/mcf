import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const TOTALS_FILE = path.join(DATA_DIR, 'sold.json');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseMoney(text) {
  const clean = String(text || '').replace(/§./g, '');
  const patterns = [
    /\$\s?([\d.,]+)/,
    /([\d.,]+)\s*(?:coins?|money|uang|rupiah)/i,
    /(?:sold|sell|terjual|dapat|earned|money|harga)[^\d-]*([\d.,]+)/i,
    /([\d.,]+)\s*\$/,
  ];
  let best = null;
  for (const re of patterns) {
    const m = clean.match(re);
    if (!m) continue;
    let raw = m[1];
    if (raw.includes(',') && raw.includes('.')) {
      raw = raw.lastIndexOf(',') > raw.lastIndexOf('.')
        ? raw.replace(/\./g, '').replace(',', '.')
        : raw.replace(/,/g, '');
    } else if ((raw.match(/\./g) || []).length > 1) {
      raw = raw.replace(/\./g, '');
    } else if (raw.includes(',') && !/,\d{1,2}$/.test(raw)) {
      raw = raw.replace(/,/g, '');
    } else if (raw.includes(',') && /,\d{1,2}$/.test(raw)) {
      raw = raw.replace(',', '.');
    }
    const n = Math.round(Number(raw));
    if (Number.isFinite(n) && n > 0) best = Math.max(best ?? 0, n);
  }
  return best;
}

export default {
  name: 'autosell',

  async init(ctx) {
    const { bot, commands, logger } = ctx;

    let totals = { money: 0, diamonds: 0, runs: 0, last: 0 };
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

    const waitForWindow = (timeoutMs = 6000) =>
      new Promise((resolve) => {
        const done = (win) => { clearTimeout(t); bot.off('windowOpen', onOpen); resolve(win); };
        const onOpen = (win) => done(win);
        const t = setTimeout(() => done(null), timeoutMs);
        bot.once('windowOpen', onOpen);
      });

    const isContainerBlock = (name) =>
      /chest|barrel|shulker|hopper|dispenser|dropper|furnace|smoker|brewing/i.test(String(name || ''));

    let busy = false;

    commands.register('autosell', {
      description: 'Ambil diamond dari container, jual lewat /sellgui, catat uangnya',
      handler: async (src) => {
        if (busy) return src.reply('Autosell sedang berjalan...');
        if (!bot.entity) return src.reply('Bot belum siap.');
        busy = true;

        const diamondId = bot.registry?.itemsByName?.diamond?.id;
        if (diamondId === undefined) {
          busy = false;
          return src.reply('ID item diamond tidak ditemukan di registry.');
        }

        let container = bot.currentWindow;
        try {
          if (!container) {
            let block = null;
            try { block = bot.blockAtCursor(5); } catch { /* ignore */ }
            if (!block || !isContainerBlock(block.name)) {
              busy = false;
              return src.reply('Tidak ada container terbuka / terlihat di depan.');
            }
            container = await bot.openContainer(block);
          }

          // 1) Ambil semua diamond dari container sampai inventory penuh
          let movedStacks = 0;
          for (let i = 0; i < 100; i += 1) {
            const inContainer = container.containerItems().find((it) => it.name === 'diamond');
            if (!inContainer) break;
            if (bot.inventory.emptySlotCount() === 0) break;
            try {
              await container.withdraw(diamondId, null, inContainer.count);
              movedStacks += 1;
            } catch (err) {
              logger.debug('withdraw berhenti:', err.message);
              break;
            }
          }

          const before = bot.inventory.items()
            .filter((it) => it.name === 'diamond')
            .reduce((sum, it) => sum + it.count, 0);
          if (before === 0) {
            bot.closeWindow(container);
            busy = false;
            return src.reply('Tidak ada diamond untuk dijual.');
          }

          // 2) Tutup container, buka /sellgui
          bot.closeWindow(container);
          await sleep(400);

          let soldMoney = 0;
          let pendingTitle = '';
          const onTitle = (text) => {
            pendingTitle += ' ' + (text || '');
            const m2 = parseMoney(text);
            if (m2) soldMoney = Math.max(soldMoney, m2);
          };
          const onMsg = (raw) => {
            const m2 = parseMoney(raw);
            if (m2) soldMoney = Math.max(soldMoney, m2);
          };
          bot.on('title', onTitle);
          bot.on('messagestr', onMsg);

          try {
            const guiPromise = waitForWindow(6000);
            bot.chat('/sellgui');
            const gui = await guiPromise;

            if (!gui) {
              bot.off('title', onTitle);
              bot.off('messagestr', onMsg);
              busy = false;
              return src.reply('GUI /sellgui tidak terbuka.');
            }

            // 3) Masukkan semua diamond ke GUI sell
            let deposited = 0;
            for (let i = 0; i < 100; i += 1) {
              const stack = bot.inventory.items().find((it) => it.name === 'diamond');
              if (!stack) break;
              try {
                await gui.deposit(diamondId, null, stack.count);
                deposited += stack.count;
              } catch (err) {
                logger.debug('deposit berhenti:', err.message);
                break;
              }
            }

            // 4) Tutup GUI untuk memicu penjualan
            bot.closeWindow(gui);
            await sleep(1800);
          } finally {
            bot.off('title', onTitle);
            bot.off('messagestr', onMsg);
          }

          if (soldMoney <= 0) soldMoney = parseMoney(pendingTitle) || 0;

          totals.money += soldMoney;
          totals.diamonds += before;
          totals.runs += 1;
          totals.last = soldMoney;
          await saveTotals();

          src.reply(
            `Autosell selesai: ${before} diamond terjual` +
            `${soldMoney ? ` seharga $${soldMoney.toLocaleString('en-US')}` : ' (nominal tidak terbaca dari layar)'}` +
            ` | total $${totals.money.toLocaleString('en-US')}`
          );
        } catch (err) {
          src.reply(`Autosell error: ${err.message}`);
        } finally {
          busy = false;
        }
      },
    });

    commands.register('totalsold', {
      description: 'Lihat total hasil penjualan',
      handler: (src, args) => {
        if (args[0] === 'reset') {
          totals = { money: 0, diamonds: 0, runs: 0, last: 0 };
          saveTotals();
          return src.reply('Total sold direset.');
        }
        src.reply(
          `Total sold: $${totals.money.toLocaleString('en-US')} | ` +
          `diamond: ${totals.diamonds} | ${totals.runs}x sell | terakhir: $${(totals.last || 0).toLocaleString('en-US')}`
        );
      },
    });
  },
};
