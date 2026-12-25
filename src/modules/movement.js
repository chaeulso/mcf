import pathfinderPkg from 'mineflayer-pathfinder';
const { pathfinder, Movements, goals } = pathfinderPkg;
const { GoalNear, GoalFollow } = goals;

export default {
  name: 'movement',

  init(ctx) {
    const { bot, logger, commands, prefix } = { ...ctx, prefix: ctx.config.bot.prefix };
    if (!bot.pathfinder) bot.loadPlugin(pathfinder);

    const defaultMovements = () => {
      const moves = new Movements(bot);
      moves.canDig = false;
      moves.allow1by1towers = false;
      moves.allowParkour = true;
      moves.allowSprinting = true;
      return moves;
    };

    bot.once('spawn', () => {
      bot.pathfinder.setMovements(defaultMovements());
      logger.debug('pathfinder ready');
    });

    commands.register('come', {
      description: 'Walk to a player',
      usage: '<player>',
      handler: (src, [name]) => {
        const target = name || (src.type === 'chat' ? src.username : null);
        const player = target && bot.players[target];
        if (!player?.entity) return src.reply(`Player ${target ?? '?'} tidak terlihat.`);
        const { x, y, z } = player.entity.position;
        bot.pathfinder.setGoal(new GoalNear(x, y, z, 2));
        src.reply(`Menuju ${target}...`);
      },
    });

    commands.register('goto', {
      description: 'Walk to coordinates',
      usage: '<x> <y> <z>',
      handler: (src, [x, y, z]) => {
        const coords = [x, y, z].map(Number);
        if (coords.some((n) => !Number.isFinite(n))) return src.reply('Format: goto x y z');
        bot.pathfinder.setGoal(new GoalNear(coords[0], coords[1], coords[2], 1));
        src.reply(`Menuju ${coords.join(', ')}`);
      },
    });

    commands.register('follow', {
      description: 'Follow a player',
      usage: '<player> [distance]',
      handler: (src, [name, dist]) => {
        const target = name || (src.type === 'chat' ? src.username : null);
        if (!bot.players[target]?.entity) return src.reply(`Player ${target ?? '?'} tidak terlihat.`);
        bot.pathfinder.setGoal(new GoalFollow(bot.players[target].entity, Number(dist) || 3), true);
        src.reply(`Mengikuti ${target}`);
      },
    });

    commands.register('stop', {
      description: 'Stop current movement',
      handler: (src) => {
        bot.pathfinder.setGoal(null);
        bot.clearControlStates();
        src.reply('Berhenti.');
      },
    });
  },
};
