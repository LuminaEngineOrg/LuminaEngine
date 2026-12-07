// lumina/core/GameObject.js
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';
import { EventBus } from './EventBus.js';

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
        this.scene = null;
        this.parent = null;
        this.children = [];
        this.events = new EventBus();
        this.userData = {};
        this._started = false;
    }

    on(event, listener, context = null) {
        return this.events.on(event, listener, context);
    }

    once(event, listener, context = null) {
        return this.events.once(event, listener, context);
    }

    off(event, listener, context) {
        return this.events.off(event, listener, context);
    }

    emit(event, ...args) {
        return this.events.emit(event, ...args);
    }

    addChild(child) {
        if (!child || child === this || this.children.includes(child)) {
            return child;
        }
        if (this.scene) {
            return this.scene.addGameObject(child, this);
        }
        child.parent = this;
        this.children.push(child);
        if (child.transform && this.transform) {
            this.transform.add(child.transform);
        }
        return child;
    }

    removeChild(child) {
        const index = this.children.indexOf(child);
        if (index === -1) return false;

        if (this.scene) {
            return this.scene.removeGameObject(child);
        }

        this.children.splice(index, 1);
        if (child.transform && this.transform) {
            this.transform.remove(child.transform);
        }
        child.parent = null;
        return true;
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

    fixedUpdate(fixedDeltaTime) {
        if (!this.active) return;

        for (const component of [...this.components]) {
            if (component.enabled && typeof component.fixedUpdate === 'function') {
                component.fixedUpdate(fixedDeltaTime);
            }
        }
    }

    update(deltaTime) {
        if (!this.active) return;

        for (const component of [...this.components]) {
            if (component.enabled) {
                component.update(deltaTime);
            }
        }
    }

    lateUpdate(deltaTime) {
        if (!this.active) return;

        for (const component of [...this.components]) {
            if (component.enabled && typeof component.lateUpdate === 'function') {
                component.lateUpdate(deltaTime);
            }
        }
    }

    destroy() {
        this.active = false;
        this.events.emit('destroy', this);
        const snapshot = [...this.components];
        this.components.length = 0;

        for (const component of snapshot) {
            if (typeof component.onDestroy === 'function') {
                component.onDestroy();
            }
            component.engine = null;
        }

        this.events.clear();
        this.children.length = 0;
        this.parent = null;
        this.scene = null;
        this.engine = null;
        this._started = false;
    }
}

export default GameObject;
