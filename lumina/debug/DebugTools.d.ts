import type * as THREE from 'three';
import type { Engine } from '../core/Engine.js';

export interface DebugStats {
    fps: number;
    frameTimeMs: number;
    drawCalls: number;
    triangles: number;
    geometries: number;
    textures: number;
    memoryMB: number | null;
    gameObjects: number;
    rigidBodies: number;
    activeScene: string;
}

export interface DebugOverlayOptions {
    visible?: boolean;
    position?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
    updateIntervalMs?: number;
}

export interface DebugGizmosOptions {
    showColliders?: boolean;
    showAxes?: boolean;
    axesSize?: number;
}

export interface DebugSystemOptions extends DebugGizmosOptions {
    overlay?: boolean;
    position?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
    updateIntervalMs?: number;
}

export class DebugOverlay {
    engine: Engine;
    position: string;
    updateIntervalMs: number;
    visible: boolean;

    constructor(engine: Engine, options?: DebugOverlayOptions);

    show(): this;
    hide(): this;
    toggle(): this;
    getStats(): DebugStats;
    update(deltaTimeSeconds: number): void;
    dispose(): void;
}

export class DebugGizmos {
    engine: Engine;
    showColliders: boolean;
    showAxes: boolean;
    axesSize: number;
    root: THREE.Group;

    constructor(engine: Engine, options?: DebugGizmosOptions);

    drawLine(from: THREE.Vector3, to: THREE.Vector3, color?: THREE.ColorRepresentation, duration?: number): THREE.Line;
    drawRay(origin: THREE.Vector3, direction: THREE.Vector3, length?: number, color?: THREE.ColorRepresentation, duration?: number): THREE.Line;
    drawBox(center: THREE.Vector3, size: THREE.Vector3, color?: THREE.ColorRepresentation, duration?: number): THREE.LineSegments;
    drawSphere(center: THREE.Vector3, radius?: number, color?: THREE.ColorRepresentation, duration?: number): THREE.LineSegments;
    drawAxes(position: THREE.Vector3, size?: number, duration?: number): THREE.AxesHelper;
    clearTransients(): void;
    update(deltaTime: number): void;
    dispose(): void;
}

export class DebugSystem {
    engine: Engine;
    overlay: DebugOverlay;
    gizmos: DebugGizmos;

    constructor(engine: Engine, options?: DebugSystemOptions);

    get showColliders(): boolean;
    set showColliders(v: boolean);
    get showAxes(): boolean;
    set showAxes(v: boolean);

    showOverlay(): this;
    hideOverlay(): this;
    toggleOverlay(): this;
    getStats(): DebugStats;

    drawLine(from: THREE.Vector3, to: THREE.Vector3, color?: THREE.ColorRepresentation, duration?: number): THREE.Line;
    drawRay(origin: THREE.Vector3, direction: THREE.Vector3, length?: number, color?: THREE.ColorRepresentation, duration?: number): THREE.Line;
    drawBox(center: THREE.Vector3, size: THREE.Vector3, color?: THREE.ColorRepresentation, duration?: number): THREE.LineSegments;
    drawSphere(center: THREE.Vector3, radius?: number, color?: THREE.ColorRepresentation, duration?: number): THREE.LineSegments;
    drawAxes(position: THREE.Vector3, size?: number, duration?: number): THREE.AxesHelper;

    update(deltaTime: number): void;
    dispose(): void;
}

export default DebugSystem;

