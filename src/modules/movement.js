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

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    commands.register('maju', {
      description: 'Maju satu block (auto jump kalau terhalang)',
      handler: async (src) => {
        if (!bot.entity) return src.reply('Bot belum siap.');
        const yaw = bot.entity.yaw;
        const start = bot.entity.position.clone();
        bot.setControlState('forward', true);
        const deadline = Date.now() + 1600;
        try {
          while (Date.now() < deadline) {
            const p = bot.entity.position;
            const dist = Math.hypot(p.x - start.x, p.z - start.z);
            if (dist >= 0.95) break;
            if (bot.entity.isCollidedHorizontally) bot.setControlState('jump', true);
            else bot.setControlState('jump', false);
            await sleep(50);
          }
        } finally {
          bot.setControlState('forward', false);
          bot.setControlState('jump', false);
        }
        const p = bot.entity.position;
        const dist = Math.hypot(p.x - start.x, p.z - start.z);
        src.reply(dist >= 0.8 ? 'Maju 1 block.' : 'Sudah mencoba maju (terhalang?).');
      },
    });

    commands.register('fwd', {
      description: 'Alias dari /maju',
      handler: (src) => commands.commands.get('maju').handler(src),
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
