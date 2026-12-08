import type * as THREE from 'three';
import type { Component } from '../core/Component.js';
import type { GameObject } from '../core/GameObject.js';

export interface OrbitCameraOptions {
    target?: THREE.Vector3 | GameObject | { x: number; y: number; z: number };
    distance?: number;
    minDistance?: number;
    maxDistance?: number;
    yaw?: number;
    pitch?: number;
    minPitch?: number;
    maxPitch?: number;
    rotateSpeed?: number;
    panSpeed?: number;
    zoomSpeed?: number;
    damping?: number;
    autoRotate?: boolean;
    autoRotateSpeed?: number;
    enableInput?: boolean;
    ignoreSelectors?: string[];
}

export class OrbitCamera extends Component {
    targetObject: GameObject | null;
    target: THREE.Vector3;
    minDistance: number;
    maxDistance: number;
    minPitch: number;
    maxPitch: number;
    distance: number;
    yaw: number;
    pitch: number;
    rotateSpeed: number;
    panSpeed: number;
    zoomSpeed: number;
    damping: number;
    autoRotate: boolean;
    autoRotateSpeed: number;
    enableInput: boolean;
    ignoreSelectors: string[];

    constructor(gameObject: GameObject, options?: OrbitCameraOptions);

    setTarget(target: THREE.Vector3 | GameObject | { x: number; y: number; z: number }): this;
    orbit(deltaYaw: number, deltaPitch: number): this;
    zoom(scrollSteps: number): this;
    pan(deltaX: number, deltaY: number): this;
    snap(): this;
}

export interface FirstPersonCameraOptions {
    sensitivity?: number;
    yaw?: number;
    pitch?: number;
    minPitch?: number;
    maxPitch?: number;
    enableMovement?: boolean;
    flyMode?: boolean;
    moveSpeed?: number;
    sprintMultiplier?: number;
    requirePointerLock?: boolean;
}

export class FirstPersonCamera extends Component {
    sensitivity: number;
    yaw: number;
    pitch: number;
    minPitch: number;
    maxPitch: number;
    enableMovement: boolean;
    flyMode: boolean;
    moveSpeed: number;
    sprintMultiplier: number;
    requirePointerLock: boolean;

    constructor(gameObject: GameObject, options?: FirstPersonCameraOptions);

    look(deltaX: number, deltaY: number): this;
}

export interface FollowCameraOptions {
    target?: GameObject | THREE.Object3D | null;
    offset?: THREE.Vector3;
    lookOffset?: THREE.Vector3;
    followMode?: 'world' | 'local';
    positionDamping?: number;
    rotationDamping?: number;
}

export class FollowCamera extends Component {
    target: GameObject | THREE.Object3D | null;
    offset: THREE.Vector3;
    lookOffset: THREE.Vector3;
    followMode: 'world' | 'local';
    positionDamping: number;
    rotationDamping: number;

    constructor(gameObject: GameObject, options?: FollowCameraOptions);

    setTarget(target: GameObject | THREE.Object3D | null): this;
    snapToTarget(): this;
}

