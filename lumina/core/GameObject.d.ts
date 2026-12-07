import type * as THREE from 'three';
import type { Component, ComponentConstructor } from './Component.js';
import type { Engine } from './Engine.js';
import type { EventBus, EventListener, UnsubscribeFn } from './EventBus.js';
import type { Scene } from './Scene.js';

export class GameObject {
    id: number;
    name: string;
    tag: string;
    active: boolean;
    transform: THREE.Object3D;
    components: Component[];
    engine: Engine | null;
    scene: Scene | null;
    parent: GameObject | null;
    children: GameObject[];
    events: EventBus;
    userData: Record<string, any>;

    constructor(name?: string, tag?: string);

    on<TArgs extends any[] = any[]>(event: string, listener: EventListener<TArgs>, context?: unknown): UnsubscribeFn;
    once<TArgs extends any[] = any[]>(event: string, listener: EventListener<TArgs>, context?: unknown): UnsubscribeFn;
    off(event: string, listener?: Function, context?: unknown): boolean;
    emit(event: string, ...args: any[]): boolean;

    addChild(child: GameObject): GameObject;
    removeChild(child: GameObject): boolean;

    addComponent<T extends Component, TArgs extends any[]>(
        ComponentClass: ComponentConstructor<T, TArgs>,
        ...args: TArgs
    ): T;
    getComponent<T extends Component>(ComponentClass: abstract new (...args: any[]) => T): T | undefined;
    getComponents<T extends Component>(ComponentClass: abstract new (...args: any[]) => T): T[];
    removeComponent(componentOrClass: Component | (abstract new (...args: any[]) => Component)): boolean;

    start(): void;
    fixedUpdate(fixedDeltaTime: number): void;
    update(deltaTime: number): void;
    lateUpdate(deltaTime: number): void;
    destroy(): void;
}

export default GameObject;

