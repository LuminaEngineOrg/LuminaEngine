import type * as THREE from 'three';
import type { Component } from '../core/Component.js';
import type { Engine } from '../core/Engine.js';
import type { GameObject } from '../core/GameObject.js';
import type { Scene } from '../core/Scene.js';

export interface SerializedTransform {
    position: [number, number, number];
    rotation: [number, number, number];
    scale: [number, number, number];
}

export interface SerializedComponent {
    type: string;
    enabled: boolean;
    data: Record<string, any>;
}

export interface SerializedGameObject {
    name: string;
    tag: string;
    active: boolean;
    transform: SerializedTransform;
    meshes: Array<Record<string, any>>;
    components: SerializedComponent[];
    children: SerializedGameObject[];
}

export interface SerializedPrefab {
    format: 'lumina-prefab';
    version: string;
    name: string;
    root: SerializedGameObject;
}

export interface SerializedScene {
    format: 'lumina-scene';
    version: string;
    name: string;
    background: string | null;
    fog: { type: 'linear'; color: string; near: number; far: number } | { type: 'exp2'; color: string; density: number } | null;
    gameObjects: SerializedGameObject[];
}

export interface PrefabInstantiateOverrides {
    name?: string;
    tag?: string;
    position?: [number, number, number] | THREE.Vector3;
    rotation?: [number, number, number] | THREE.Euler;
    scale?: [number, number, number] | THREE.Vector3;
    components?: Record<string, Record<string, any>>;
}

export interface ComponentSerializerHandlers<T extends Component = Component> {
    serialize?: (component: T) => Record<string, any>;
    deserialize?: (gameObject: GameObject, data: Record<string, any>) => T;
}

export class Prefab {
    format: string;
    version: string;
    name: string;
    root: SerializedGameObject;

    constructor(data: SerializedPrefab, registry?: any);

    instantiate(overrides?: PrefabInstantiateOverrides): GameObject;
    toJSON(): SerializedPrefab;
    stringify(indent?: number): string;

    static fromGameObject(gameObject: GameObject, name?: string | null, registry?: any): Prefab;
    static parse(jsonOrString: SerializedPrefab | SerializedGameObject | string, registry?: any): Prefab;
}

export declare const SceneSerializer: {
    serializeGameObject(gameObject: GameObject, registry?: any): SerializedGameObject;
    deserializeGameObject(data: SerializedGameObject, overrides?: PrefabInstantiateOverrides, registry?: any): GameObject;
    serializeScene(scene: Scene, registry?: any): SerializedScene;
    deserializeScene(jsonOrString: SerializedScene | string, options?: { name?: string }, registry?: any): Scene;
};

export class PrefabSystem {
    engine: Engine | null;

    constructor(engine?: Engine | null);

    registerComponent<T extends Component>(
        typeName: string,
        ComponentClass: new (gameObject: GameObject, ...args: any[]) => T,
        handlers?: ComponentSerializerHandlers<T>
    ): this;

    registerPrefab(name: string, source: Prefab | GameObject | SerializedPrefab | SerializedGameObject | string): Prefab;
    getPrefab(name: string): Prefab | null;
    hasPrefab(name: string): boolean;
    getPrefabNames(): string[];
    removePrefab(name: string): boolean;
    createPrefab(gameObject: GameObject, name?: string | null): Prefab;
    instantiate(
        nameOrPrefab: string | Prefab | SerializedPrefab | string,
        overrides?: PrefabInstantiateOverrides,
        targetScene?: Scene | false | null
    ): GameObject;

    serializeGameObject(gameObject: GameObject): SerializedGameObject;
    deserializeGameObject(data: SerializedGameObject, overrides?: PrefabInstantiateOverrides): GameObject;
    serializeScene(scene?: Scene | null): SerializedScene;
    stringifyScene(scene?: Scene | null, indent?: number): string;
    deserializeScene(jsonOrString: SerializedScene | string, options?: { name?: string }): Scene;
}

export default PrefabSystem;

