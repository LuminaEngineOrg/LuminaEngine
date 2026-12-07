import type * as THREE from 'three';
import type { Scene } from './Scene.js';

export interface RendererOptions {
    width?: number;
    height?: number;
    antialias?: boolean;
    alpha?: boolean;
    powerPreference?: WebGLPowerPreference;
    maxPixelRatio?: number;
    shadows?: boolean;
    shadowMapType?: THREE.ShadowMapType;
    fov?: number;
    near?: number;
    far?: number;
    autoResize?: boolean;
}

export class Renderer {
    renderer: THREE.WebGLRenderer;
    domElement: HTMLCanvasElement;
    scene: THREE.Scene | null;
    camera: THREE.PerspectiveCamera;
    autoResize: boolean;

    constructor(canvasOrId: string | HTMLCanvasElement, options?: RendererOptions);

    setSize(width: number, height: number): void;
    onWindowResize(): void;
    render(sceneOverride?: THREE.Scene | null, cameraOverride?: THREE.Camera | null): void;
    renderScenes(scenes: Scene[], primaryScene?: Scene | null, cameraOverride?: THREE.Camera | null): void;
    dispose(): void;
}

export default Renderer;

