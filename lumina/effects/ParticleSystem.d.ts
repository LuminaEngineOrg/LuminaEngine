import type * as THREE from 'three';
import type { Component } from '../core/Component.js';
import type { GameObject } from '../core/GameObject.js';

export type ParticleShape = 'point' | 'sphere' | 'cone' | 'box';
export type ParticleBlending = 'additive' | 'normal';
export type ParticleGeometryType = 'sphere' | 'box' | 'octahedron' | 'icosahedron' | 'plane';
export type ParticlePresetName = 'fire' | 'smoke' | 'sparks' | 'trail' | 'magic';

export interface ScalarKeyframe {
    t: number;
    value: number;
}

export interface ColorGradientStop {
    t: number;
    color: THREE.ColorRepresentation;
    alpha?: number;
}

export type ScalarCurve = number | ((t: number) => number) | ScalarKeyframe[];

export interface ParticleSystemOptions {
    preset?: ParticlePresetName;
    maxParticles?: number;
    rate?: number;
    lifetime?: number | [number, number];
    speed?: number | [number, number];
    startSize?: number | [number, number];
    sizeOverLifetime?: ScalarCurve;
    colorOverLifetime?: ColorGradientStop[];
    shape?: ParticleShape;
    shapeRadius?: number;
    shapeBoxSize?: THREE.Vector3 | [number, number, number];
    coneAngle?: number;
    gravity?: THREE.Vector3 | [number, number, number];
    drag?: number;
    angularSpeed?: number;
    worldSpace?: boolean;
    blending?: ParticleBlending;
    geometryType?: ParticleGeometryType;
    geometry?: THREE.BufferGeometry;
    material?: THREE.Material;
    opacity?: number;
    autoStart?: boolean;
    loop?: boolean;
    duration?: number;
}

export declare const ParticlePresets: Readonly<Record<ParticlePresetName, ParticleSystemOptions>>;

export declare function evaluateScalarCurve(curve: ScalarCurve, t: number, fallback?: number): number;
export declare function evaluateColorGradient(
    stops: Array<ColorGradientStop & { _color: THREE.Color }>,
    t: number,
    outColor?: THREE.Color
): { color: THREE.Color; alpha: number };

export class ParticleSystem extends Component {
    presetName: string | null;
    maxParticles: number;
    rate: number;
    lifetime: number | [number, number];
    speed: number | [number, number];
    startSize: number | [number, number];
    sizeOverLifetime: ScalarCurve;
    colorOverLifetime: Array<ColorGradientStop & { _color: THREE.Color }>;
    shape: ParticleShape;
    shapeRadius: number;
    shapeBoxSize: THREE.Vector3;
    coneAngle: number;
    gravity: THREE.Vector3;
    drag: number;
    angularSpeed: number;
    worldSpace: boolean;
    blendingMode: ParticleBlending;
    geometryType: ParticleGeometryType;
    emitting: boolean;
    loop: boolean;
    duration: number;
    instancedMesh: THREE.InstancedMesh;

    constructor(gameObject: GameObject, options?: ParticleSystemOptions);

    get activeCount(): number;

    setColorGradient(stops: ColorGradientStop[]): this;
    setSizeCurve(curve: ScalarCurve): this;
    applyPreset(presetName: ParticlePresetName): this;
    play(): this;
    stop(clearExisting?: boolean): this;
    clear(): this;
    burst(count?: number): this;
}

export default ParticleSystem;

