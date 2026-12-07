import type * as THREE from 'three';
import type { Engine } from './Engine.js';
import type { GameObject } from './GameObject.js';
import type { Scene } from './Scene.js';

export class Component {
    gameObject: GameObject;
    transform: THREE.Object3D;
    engine: Engine | null;
    enabled: boolean;

    constructor(gameObject: GameObject);

    get scene(): Scene | null;

    start(): void;
    fixedUpdate(fixedDeltaTime: number): void;
    update(deltaTime: number): void;
    lateUpdate(deltaTime: number): void;
    onDestroy(): void;
}

export type ComponentConstructor<T extends Component = Component, TArgs extends any[] = any[]> =
    new (gameObject: GameObject, ...args: TArgs) => T;

export default Component;

