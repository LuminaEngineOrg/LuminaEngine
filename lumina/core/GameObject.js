// lumina/core/GameObject.js
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';

let nextGameObjectId = 1;

export class GameObject {
    constructor(name = 'GameObject', tag = 'default') {
        this.id = nextGameObjectId++;
        this.name = name;
        this.tag = tag;
        this.active = true;
        this.transform = new THREE.Object3D();
        this.transform.name = name;
        this.components = [];
        this.engine = null;
        this._started = false;
    }

    addComponent(ComponentClass, ...args) {
        const component = new ComponentClass(this, ...args);
        this.components.push(component);

        if (this._started && this.engine) {
            component.engine = this.engine;
            component.start();
        }

        return component;
    }

    getComponent(ComponentClass) {
        return this.components.find(c => c instanceof ComponentClass);
    }

    getComponents(ComponentClass) {
        return this.components.filter(c => c instanceof ComponentClass);
    }

    removeComponent(componentOrClass) {
        const index = typeof componentOrClass === 'function'
            ? this.components.findIndex(c => c instanceof componentOrClass)
            : this.components.indexOf(componentOrClass);

        if (index === -1) return false;

        const [removed] = this.components.splice(index, 1);
        if (typeof removed.onDestroy === 'function') {
            removed.onDestroy();
        }
        removed.engine = null;
        return true;
    }

    start() {
        if (this._started) return;
        this._started = true;

        for (const component of [...this.components]) {
            component.engine = this.engine;
            component.start();
        }
    }

    update(deltaTime) {
        if (!this.active) return;

        for (const component of this.components) {
            if (component.enabled) {
                component.update(deltaTime);
            }
        }
    }

    destroy() {
        this.active = false;
        const snapshot = [...this.components];
        this.components.length = 0;

        for (const component of snapshot) {
            if (typeof component.onDestroy === 'function') {
                component.onDestroy();
            }
            component.engine = null;
        }

        this.engine = null;
        this._started = false;
    }
}

export default GameObject;
