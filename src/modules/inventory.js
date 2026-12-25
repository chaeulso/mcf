const HOTBAR_START = 36;

export default {
  name: 'inventory',

  init(ctx) {
    const { bot, commands } = ctx;

    commands.register('hotbar', {
      description: 'Lihat item di hotbar (bernomor 1-9)',
      handler: (src) => {
        const lines = [];
        for (let i = 0; i < 9; i += 1) {
          const slot = HOTBAR_START + i;
          const item = bot.inventory.slots[slot];
          const active = bot.quickBarSlot === i ? ' <-- dipakai' : '';
          lines.push(`[${i + 1}] ${item ? `${item.name} x${item.count}` : '-'}${active}`);
        }
        src.reply(`Hotbar: ${lines.join(' | ')}`);
      },
    });

    commands.register('inventory', {
      description: 'Lihat semua item di inventory',
      usage: '[nomor slot]',
      handler: (src, [slotArg]) => {
        if (slotArg !== undefined) {
          const slot = Number(slotArg);
          const item = bot.inventory.slots[slot];
          if (!item) return src.reply(`Slot ${slot}: kosong.`);
          return src.reply(`Slot ${slot}: ${item.name} x${item.count}`);
        }

        const items = bot.inventory.items();
        if (!items.length) return src.reply('Inventory kosong.');

        const lines = items.map((item) => {
          const inHotbar = item.slot >= HOTBAR_START && item.slot <= HOTBAR_START + 8;
          const hotbarNo = inHotbar ? ` (hotbar ${item.slot - HOTBAR_START + 1})` : '';
          return `[slot ${item.slot}] ${item.name} x${item.count}${hotbarNo}`;
        });
        src.reply(`Inventory (${items.length} stack): ${lines.join(' | ')}`);
      },
    });

    commands.register('inv', {
      description: 'Alias dari /inventory',
      handler: (src, args) => commands.commands.get('inventory').handler(src, args),
    });

    commands.register('held', {
      description: 'Lihat item yang sedang dipegang',
      handler: (src) => {
        const item = bot.heldItem;
        src.reply(item ? `${item.name} x${item.count}` : 'Tangan kosong.');
      },
    });

    commands.register('drop', {
      description: 'Buang item di tangan',
      handler: async (src) => {
        if (!bot.heldItem) return src.reply('Tangan kosong.');
        await bot.tossStack(bot.heldItem);
        src.reply('Item dibuang.');
      },
    });
  },
};
