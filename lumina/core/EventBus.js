// lumina/core/EventBus.js
// Lightweight publish/subscribe signal bus for Engine, Scene, and GameObject
// author: Nazaryan A.K.
// github: @Sl1dee36

export class EventBus {
    constructor() {
        /** @type {Map<string, Set<{ listener: Function, context: any, once: boolean }>>} */
        this._listeners = new Map();
    }

    /**
     * Subscribe to an event. Use '*' to listen to all events (receives event name as first argument).
     * @param {string} event
     * @param {Function} listener
     * @param {any} [context=null]
     * @returns {() => void} Unsubscribe function
     */
    on(event, listener, context = null) {
        if (typeof listener !== 'function') {
            throw new TypeError('EventBus.on: listener must be a function.');
        }

        let set = this._listeners.get(event);
        if (!set) {
            set = new Set();
            this._listeners.set(event, set);
        }

        const entry = { listener, context, once: false };
        set.add(entry);

        return () => {
            set.delete(entry);
            if (set.size === 0) {
                this._listeners.delete(event);
            }
        };
    }

    /**
     * Subscribe to an event once; automatically unsubscribes after first invocation.
     * @param {string} event
     * @param {Function} listener
     * @param {any} [context=null]
     * @returns {() => void} Unsubscribe function
     */
    once(event, listener, context = null) {
        if (typeof listener !== 'function') {
            throw new TypeError('EventBus.once: listener must be a function.');
        }

        let set = this._listeners.get(event);
        if (!set) {
            set = new Set();
            this._listeners.set(event, set);
        }

        const entry = { listener, context, once: true };
        set.add(entry);

        return () => {
            set.delete(entry);
            if (set.size === 0) {
                this._listeners.delete(event);
            }
        };
    }

    /**
     * Unsubscribe a specific listener (or all listeners for the event if listener is omitted).
     * @param {string} event
     * @param {Function} [listener]
     * @param {any} [context]
     * @returns {boolean}
     */
    off(event, listener, context) {
        const set = this._listeners.get(event);
        if (!set) return false;

        if (!listener) {
            return this._listeners.delete(event);
        }

        let removed = false;
        for (const entry of set) {
            const contextMatches = context === undefined || entry.context === context;
            if (entry.listener === listener && contextMatches) {
                set.delete(entry);
                removed = true;
            }
        }

        if (set.size === 0) {
            this._listeners.delete(event);
        }

        return removed;
    }

    /**
     * Emit an event synchronously to all registered listeners.
     * @param {string} event
     * @param {...any} args
     * @returns {boolean} True if at least one listener was invoked
     */
    emit(event, ...args) {
        let invoked = false;

        const set = this._listeners.get(event);
        if (set && set.size > 0) {
            for (const entry of [...set]) {
                if (!set.has(entry)) continue;
                if (entry.once) {
                    set.delete(entry);
                }
                entry.listener.apply(entry.context, args);
                invoked = true;
            }
            if (set.size === 0) {
                this._listeners.delete(event);
            }
        }

        if (event !== '*') {
            const wildcards = this._listeners.get('*');
            if (wildcards && wildcards.size > 0) {
                for (const entry of [...wildcards]) {
                    if (!wildcards.has(entry)) continue;
                    if (entry.once) {
                        wildcards.delete(entry);
                    }
                    entry.listener.call(entry.context, event, ...args);
                    invoked = true;
                }
                if (wildcards.size === 0) {
                    this._listeners.delete('*');
                }
            }
        }

        return invoked;
    }

    /**
     * Returns true if the event has at least one listener.
     * @param {string} event
     * @returns {boolean}
     */
    hasListeners(event) {
        const set = this._listeners.get(event);
        return Boolean(set && set.size > 0);
    }

    /**
     * Returns the number of listeners registered for an event (or total if omitted).
     * @param {string} [event]
     * @returns {number}
     */
    listenerCount(event) {
        if (event !== undefined) {
            return this._listeners.get(event)?.size ?? 0;
        }
        let total = 0;
        for (const set of this._listeners.values()) {
            total += set.size;
        }
        return total;
    }

    /**
     * Clear listeners for a specific event, or all events if omitted.
     * @param {string} [event]
     */
    clear(event) {
        if (event !== undefined) {
            this._listeners.delete(event);
        } else {
            this._listeners.clear();
        }
    }
}

export default EventBus;

