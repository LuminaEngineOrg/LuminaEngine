import type * as THREE from 'three';
import type { Component } from '../core/Component.js';
import type { GameObject } from '../core/GameObject.js';

export type JointType = 'weld' | 'hinge' | 'wheel' | 'lever' | 'slider' | 'spring';

export interface JointOptions {
    type?: JointType;
    parent?: GameObject | null;
    anchor?: THREE.Vector3;
    axis?: THREE.Vector3;
    steerAxis?: THREE.Vector3;
    minLimit?: number;
    maxLimit?: number;
    value?: number;
    spinSpeed?: number;
    steerAngle?: number;
    linkedSource?: Joint | null;
    linkRatio?: number;
}

export class Joint extends Component {
    type: JointType;
    parent: GameObject | null;
    anchor: THREE.Vector3;
    axis: THREE.Vector3;
    steerAxis: THREE.Vector3;
    minLimit: number;
    maxLimit: number;
    value: number;
    spinSpeed: number;
    steerAngle: number;
    linkedSource: Joint | null;
    linkRatio: number;

    constructor(gameObject: GameObject, options?: JointOptions);

    captureRestPose(): void;
    setValue(val: number): void;
    setSteer(deg: number): void;
    setSpinSpeed(degPerSec: number): void;
}

export default Joint;

