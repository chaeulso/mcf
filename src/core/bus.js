import { EventEmitter } from 'node:events';

// Internal event bus: modules talk to each other without importing each other.
export class Bus extends EventEmitter {
  constructor(logger) {
    super();
    this.logger = logger;
    this.setMaxListeners(50);
    this.forwardTo = null;
  }

  safeEmit(event, ...args) {
    for (const listener of this.listeners(event)) {
      try {
        listener(...args);
      } catch (err) {
        this.logger.error(`listener for "${event}" failed:`, err);
      }
    }
    if (this.forwardTo) this.forwardTo.safeEmit(event, ...args);
  }
}
