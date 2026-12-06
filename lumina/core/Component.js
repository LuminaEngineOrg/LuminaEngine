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

    start() {
        // Override in subclasses
    }

    update(deltaTime) {
        // Override in subclasses
    }

    onDestroy() {
        // Override in subclasses to release resources/subscriptions
    }
}

export default Component;
