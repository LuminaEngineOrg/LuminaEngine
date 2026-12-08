import type * as THREE from 'three';
import type { Component } from '../core/Component.js';
import type { GameObject } from '../core/GameObject.js';
import type { Scene } from '../core/Scene.js';

export interface LODLevel {
    distance: number;
    object: THREE.Object3D;
}

export interface LODComponentOptions {
    levels?: LODLevel[];
    cullDistance?: number;
    hysteresis?: number;
    autoAttach?: boolean;
}

export class LODComponent extends Component {
    levels: LODLevel[];
    cullDistance: number;
    hysteresis: number;
    autoAttach: boolean;
    forcedLevel: number | null;

    constructor(gameObject: GameObject, options?: LODComponentOptions);

    get currentLevel(): number;
    addLevel(distance: number, object: THREE.Object3D): this;
    setForcedLevel(levelIndex: number | null): this;
    evaluateForCamera(cameraWorldPos: THREE.Vector3): number;
}

export interface InstanceBatchOptions {
    minCount?: number;
    includeDynamic?: boolean;
    tagFilter?: string | null;
}

export interface InstanceBatchReport {
    batchesCreated: number;
    meshesMerged: number;
    drawCallsSaved: number;
    batches: THREE.InstancedMesh[];
}

export class InstanceBatcher {
    constructor();

    get batchCount(): number;
    batchScene(scene: Scene, options?: InstanceBatchOptions): InstanceBatchReport;
    unbatch(): this;
    dispose(): void;
}

export interface CullHintOptions {
    frustumCulled?: boolean;
    maxDistance?: number;
    minScreenSize?: number;
    boundingRadius?: number;
    occluded?: boolean;
}

export class CullHintComponent extends Component {
    frustumCulled: boolean;
    maxDistance: number;
    minScreenSize: number;
    boundingRadius: number;
    occluded: boolean;

    constructor(gameObject: GameObject, options?: CullHintOptions);

    get isCulled(): boolean;
    applyFrustumHint(enabled: boolean): this;
    setOccluded(occluded: boolean): this;
    evaluateForCamera(threeCamera: THREE.Camera): boolean;
}

