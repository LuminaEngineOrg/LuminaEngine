import type * as THREE from 'three';
import type { PostProcessingPipeline } from '../graphics/PostProcessing.js';
import type { UICanvas } from '../ui/UICanvas.js';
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
    toneMapping?: THREE.ToneMapping;
    exposure?: number;
    fov?: number;
    near?: number;
    far?: number;
    autoResize?: boolean;
}

export class Renderer {
    renderer: THREE.WebGLRenderer;
    domElement: HTMLCanvasElement;
    width: number;
    height: number;
    scene: THREE.Scene | null;
    camera: THREE.Camera;
    postProcessing: PostProcessingPipeline | null;
    uiOverlay: UICanvas | null;
    autoResize: boolean;

    constructor(canvasOrId: string | HTMLCanvasElement, options?: RendererOptions);

    resetToDefaultCamera(): THREE.PerspectiveCamera;
    onResize(listener: (width: number, height: number) => void): () => void;
    setSize(width: number, height: number): void;
    onWindowResize(): void;
    render(sceneOverride?: THREE.Scene | null, cameraOverride?: THREE.Camera | null): void;
    renderScenes(scenes: Scene[], primaryScene?: Scene | null, cameraOverride?: THREE.Camera | null): void;
    dispose(): void;
}

export default Renderer;

