// Command registry + chat/console dispatcher.
export class CommandRegistry {
  constructor({ prefix, owners, logger }) {
    this.prefix = prefix;
    this.owners = new Set(owners);
    this.logger = logger;
    this.commands = new Map();
  }

  register(name, { description = '', usage = '', ownerOnly = false, handler }) {
    if (this.commands.has(name)) throw new Error(`command "${name}" already registered`);
    this.commands.set(name, { name, description, usage, ownerOnly, handler });
    return this;
  }

  list() {
    return [...this.commands.values()];
  }

  isOwner(username) {
    return this.owners.has(username);
  }

  async dispatch(source, raw) {
    const text = String(raw || '').trim();
    if (!text.startsWith(this.prefix)) return false;

    const [name, ...args] = text.slice(this.prefix.length).trim().split(/\s+/);
    if (!name) return false;

    const cmd = this.commands.get(name.toLowerCase());
    if (!cmd) {
      source.reply(`Perintah tidak dikenal: ${name}. Coba ${this.prefix}help`);
      return true;
    }
    if (cmd.ownerOnly && source.type === 'chat' && !this.isOwner(source.username)) {
      source.reply('Kamu tidak punya izin untuk perintah ini.');
      return true;
    }

    try {
      await cmd.handler(source, args);
    } catch (err) {
      this.logger.error(`command ${name} failed:`, err);
      source.reply(`Error: ${err.message}`);
    }
    return true;
  }
}

export function chatSource(bot, username) {
  return {
    type: 'chat',
    username,
    reply: (msg) => bot.chat(String(msg)),
  };
}

export function consoleSource(bot) {
  return {
    type: 'console',
    username: 'console',
    reply: (msg) => bot.chat(String(msg)),
  };
}
