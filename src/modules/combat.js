import pvpPkg from 'mineflayer-pvp';
const { plugin: pvpPlugin } = pvpPkg;

export default {
  name: 'combat',

  init(ctx) {
    const { bot, commands } = ctx;
    if (!bot.pvp) bot.loadPlugin(pvpPlugin);

    commands.register('guard', {
      description: 'Attack nearby hostile mobs',
      handler: (src) => {
        const mob = bot.nearestEntity(
          (e) => e.type === 'mob' && e.kind === 'Hostile mobs' && e.position.distanceTo(bot.entity.position) < 16
        );
        if (!mob) return src.reply('Tidak ada mob berbahaya di dekat sini.');
        bot.pvp.attack(mob);
        src.reply(`Menyerang ${mob.name}.`);
      },
    });

    commands.register('attack', {
      description: 'Attack a player by name',
      usage: '<player>',
      ownerOnly: true,
      handler: (src, [name]) => {
        const entity = bot.players[name]?.entity;
        if (!entity) return src.reply(`Player ${name ?? '?'} tidak terlihat.`);
        bot.pvp.attack(entity);
        src.reply(`Menyerang ${name}.`);
      },
    });

    commands.register('peace', {
      description: 'Stop attacking',
      handler: (src) => {
        bot.pvp.stop();
        src.reply('Berhenti menyerang.');
      },
    });
  },
};
