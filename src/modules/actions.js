export default {
  name: 'actions',

  init(ctx) {
    const { bot, commands } = ctx;
    const REACH = 5;

    const targetBlock = () => {
      if (!bot.entity) return null;
      try {
        return bot.blockAtCursor(REACH);
      } catch {
        return null;
      }
    };

    const describe = (block) => {
      const pos = block.position;
      const extra = [];
      if (block.type !== undefined && bot.registry?.blocks?.[block.type]?.displayName) {
        extra.push(block.displayName);
      }
      return `${block.name} @ ${pos.x}, ${pos.y}, ${pos.z}${extra.length ? ` (${extra.join(', ')})` : ''}`;
    };

    commands.register('whatisee', {
      description: 'Lihat block yang sedang diarahkan di depan',
      handler: (src) => {
        if (!bot.entity) return src.reply('Bot belum siap.');
        const block = targetBlock();
        if (!block) return src.reply('Tidak ada block yang diarahkan di depan.');
        src.reply(`Di depan: ${describe(block)}`);
      },
    });

    commands.register('interact', {
      description: 'Klik kanan / interaksi dengan block yang diarahkan',
      handler: async (src) => {
        if (!bot.entity) return src.reply('Bot belum siap.');
        const block = targetBlock();
        if (block) {
          try {
            await bot.activateBlock(block);
            return src.reply(`Interaksi dengan ${block.name} @ ${block.position.x}, ${block.position.y}, ${block.position.z}`);
          } catch (err) {
            return src.reply(`Gagal interaksi: ${err.message}`);
          }
        }
        try {
          await bot.activateItem();
          src.reply('Klik kanan di udara (pakai item di tangan).');
        } catch (err) {
          src.reply(`Gagal interaksi: ${err.message}`);
        }
      },
    });

    commands.register('container', {
      description: 'Lihat isi container yang sedang terbuka (atau buka block di depan)',
      usage: '[semua|tutup]',
      handler: async (src, args) => {
        if (!bot.entity) return src.reply('Bot belum siap.');

        const arg = (args[0] || '').toLowerCase();
        const formatItems = (items) =>
          items.length
            ? items.map((it) => `[slot ${it.slot}] ${it.name} x${it.count}`).join(' | ')
            : 'kosong.';

        // 1) Container sedang terbuka (window aktif)
        const win = bot.currentWindow;
        if (win) {
          if (arg === 'tutup') {
            bot.closeWindow(win);
            return src.reply('Container ditutup.');
          }
          const items = typeof win.containerItems === 'function' ? win.containerItems() : [];
          let text = `${win.type || 'container'}: ${formatItems(items)}`;
          if (arg === 'semua') {
            const inv = bot.inventory.items();
            text += ` || Inventory: ${formatItems(inv)}`;
          }
          return src.reply(text);
        }

        if (arg === 'tutup') return src.reply('Tidak ada container yang terbuka.');

        // 2) Tidak ada window aktif → coba buka block di depan
        const block = targetBlock();
        if (!block) return src.reply('Tidak ada container terbuka dan tidak ada block di depan.');

        const name = String(block.name || '');
        if (!/chest|barrel|shulker|hopper|dispenser|dropper|furnace|smoker|brewing|crafting|crafter|lectern|beacon|offer|anvil/i.test(name)) {
          return src.reply(`Tidak ada container terbuka. Block di depan: ${name} (bukan container)`);
        }

        try {
          const container = await bot.openContainer(block);
          const items = container.containerItems();
          src.reply(`Dibuka ${name}: ${formatItems(items)}`);
          if (arg !== 'semua') container.close();
          else src.reply('(container dibiarkan terbuka; ketik /container tutup untuk menutup)');
        } catch (err) {
          src.reply(`Gagal membuka container: ${err.message}`);
        }
      },
    });

    const lookVertical = async (src, degrees, sign) => {
      if (!bot.entity) return src.reply('Bot belum siap.');
      const deg = Number.isFinite(degrees) ? Math.min(90, Math.max(1, Math.abs(degrees))) : 60;
      const pitch = sign * (deg * Math.PI) / 180; // di mineflayer, pitch positif = ke atas
      try {
        await bot.look(bot.entity.yaw, pitch, true);
        src.reply(`Kamera diarahkan ke ${sign > 0 ? 'atas' : 'bawah'} (${deg}°).`);
      } catch (err) {
        src.reply(`Gagal mengarahkan kamera: ${err.message}`);
      }
    };

    commands.register('lookup', {
      description: 'Arahkan kamera ke atas',
      usage: '[derajat]',
      handler: (src, [deg]) => lookVertical(src, Number(deg) || 60, 1),
    });

    commands.register('lookdown', {
      description: 'Arahkan kamera ke bawah',
      usage: '[derajat]',
      handler: (src, [deg]) => lookVertical(src, Number(deg) || 60, -1),
    });

    commands.register('atas', {
      description: 'Alias dari /lookup',
      handler: (src, args) => commands.commands.get('lookup').handler(src, args),
    });

    commands.register('bawah', {
      description: 'Alias dari /lookdown',
      handler: (src, args) => commands.commands.get('lookdown').handler(src, args),
    });

    // alias typo-friendly
    commands.register('ibteract', {
      description: 'Alias dari /interact',
      handler: (src) => commands.commands.get('interact').handler(src, []),
    });
  },
};
