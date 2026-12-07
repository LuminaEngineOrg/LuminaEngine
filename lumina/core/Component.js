// lumina/core/Component.js
// author: Nazaryan A.K.
// github: @Sl1dee36

export class Component {
    constructor(gameObject) {
        this.gameObject = gameObject;
        this.transform = gameObject.transform;
        this.engine = null;
        this.enabled = true;
    }

    get scene() {
        return this.gameObject?.scene ?? null;
    }

    start() {
        // Override in subclasses
    }

    fixedUpdate(fixedDeltaTime) {
        // Override in subclasses for deterministic physics / fixed-step logic
    }

    update(deltaTime) {
        // Override in subclasses
    }

    lateUpdate(deltaTime) {
        // Override in subclasses (e.g., camera follow after movement)
    }

    onDestroy() {
        // Override in subclasses to release resources/subscriptions
    }
}

export default Component;
