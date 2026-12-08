import type * as THREE from 'three';
import type { Component } from '../core/Component.js';
import type { GameObject } from '../core/GameObject.js';

export type CameraProjectionType = 'perspective' | 'orthographic';

export interface CameraComponentOptions {
    type?: CameraProjectionType;
    fov?: number;
    aspect?: number;
    near?: number;
    far?: number;
    orthoSize?: number;
    zoom?: number;
    priority?: number;
    isMain?: boolean;
    active?: boolean;
}

export class CameraComponent extends Component {
    type: CameraProjectionType;
    fov: number;
    aspect: number;
    near: number;
    far: number;
    orthoSize: number;
    priority: number;
    isMain: boolean;
    threeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera;

    constructor(gameObject: GameObject, options?: CameraComponentOptions);

    setActive(): this;
    setAspect(aspect: number): this;
    setFov(fov: number): this;
    setOrthoSize(size: number): this;
    setClipPlanes(near: number, far: number): this;
    lookAt(target: THREE.Vector3 | GameObject): this;
    lookAt(x: number, y: number, z: number): this;
    getWorldPosition(out?: THREE.Vector3): THREE.Vector3;
    getForward(out?: THREE.Vector3): THREE.Vector3;
    screenToWorldRay(ndcX: number, ndcY: number): THREE.Ray;
}

export default CameraComponent;

