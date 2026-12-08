import type * as THREE from 'three';
import type { Engine } from '../core/Engine.js';
import type { Scene, SceneFogOptions } from '../core/Scene.js';
import type { ToneMappingMode } from './PostProcessing.js';

export type EnvironmentPresetId =
    | 'studio_softbox'
    | 'daylight_sky'
    | 'sunset_golden'
    | 'neon_garage'
    | 'warehouse'
    | 'night_moon'
    | 'none';

export interface ProceduralSkyOptions {
    radius?: number;
    topColor?: string | number | THREE.Color;
    horizonColor?: string | number | THREE.Color;
    bottomColor?: string | number | THREE.Color;
    sunColor?: string | number | THREE.Color;
    sunSize?: number;
    sunIntensity?: number;
    elevation?: number;
    azimuth?: number;
}

export interface ProceduralSkyMesh extends THREE.Mesh {
    setSunAngles(elevationDeg: number, azimuthDeg?: number): this;
}

export interface EnvironmentPresetConfig {
    id: string;
    label: string;
    bgColor: string;
    fog: SceneFogOptions | null;
    toneMapping: ToneMappingMode;
    exposure: number;
    envIntensity: number;
    sky?: ProceduralSkyOptions;
    lights?: {
        hemi?: { skyColor: string; groundColor: string; intensity: number };
        key?: { color: string; intensity: number; position: [number, number, number]; shadows?: boolean };
        fill?: { color: string; intensity: number; position: [number, number, number] };
    };
}

export interface ApplyEnvironmentPresetOptions {
    applyLights?: boolean;
    applyBackground?: boolean;
    useProceduralSky?: boolean;
    useEnvironmentAsBackground?: boolean;
    applyFog?: boolean;
    applyToneMapping?: boolean;
    shadowExtent?: number;
}

export interface LoadHDRIOptions {
    isHdr?: boolean;
    scene?: Scene | null;
    setBackground?: boolean;
}

export declare const ENVIRONMENT_PRESETS: Record<EnvironmentPresetId, EnvironmentPresetConfig>;

export function createProceduralSky(options?: ProceduralSkyOptions): ProceduralSkyMesh;

export class EnvironmentSystem {
    engine: Engine | null;

    constructor(engine?: Engine | null);

    registerPreset(id: string, presetConfig: Partial<EnvironmentPresetConfig>): this;
    getPreset(id: string): EnvironmentPresetConfig | null;
    listPresets(): string[];
    getPresetEnvironmentTexture(presetId: string): THREE.Texture | null;
    loadHDRI(url: string, options?: LoadHDRIOptions): Promise<THREE.Texture | null>;
    setProceduralSky(scene: Scene, options?: ProceduralSkyOptions): ProceduralSkyMesh | null;
    clearPreset(scene: Scene): void;
    applyPreset(
        scene: Scene | null,
        presetId: EnvironmentPresetId | string,
        options?: ApplyEnvironmentPresetOptions
    ): {
        preset: EnvironmentPresetConfig;
        environment: THREE.Texture | null;
        lights: THREE.Light[];
        sky: ProceduralSkyMesh | null;
    };
    getActivePresetId(scene?: Scene | null): string | null;
    dispose(): void;
}

export default EnvironmentSystem;

