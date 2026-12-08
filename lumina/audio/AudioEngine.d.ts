import type * as THREE from 'three';
import type { Component } from '../core/Component.js';
import type { EventBus } from '../core/EventBus.js';
import type { GameObject } from '../core/GameObject.js';

export interface AudioEngineOptions {
    masterVolume?: number;
    busVolumes?: Record<string, number>;
    events?: EventBus | null;
}

export interface ProceduralSoundOptions {
    frequency?: number;
    endFrequency?: number;
    duration?: number;
    type?: 'sine' | 'square' | 'triangle' | 'sawtooth' | 'noise';
    gain?: number;
}

export interface Play2DOptions {
    bus?: string;
    volume?: number;
    loop?: boolean;
    playbackRate?: number;
    detune?: number;
}

export interface AudioPlaybackHandle {
    id: number;
    name: string;
    bus: string;
    volume: number;
    loop: boolean;
    playbackRate: number;
    readonly isPlaying: boolean;
    readonly effectiveVolume: number;
    setVolume(v: number): void;
    pause(): void;
    stop(): void;
}

export class AudioEngine {
    events: EventBus | null;
    supported: boolean;
    listener: THREE.AudioListener | null;

    constructor(options?: AudioEngineOptions);

    get context(): AudioContext | null;
    ensureListener(): THREE.AudioListener | null;
    unlock(): Promise<string>;
    attachToCamera(threeCamera: THREE.Camera | null): this;

    createBus(name: string, volume?: number): { name: string; volume: number; muted: boolean; gainNode: GainNode | null };
    getBusNames(): string[];
    setMasterVolume(volume: number): this;
    getMasterVolume(): number;
    mute(): this;
    unmute(): this;
    isMuted(): boolean;
    setBusVolume(busName: string, volume: number): this;
    getBusVolume(busName: string): number;
    muteBus(busName: string): this;
    unmuteBus(busName: string): this;
    isBusMuted(busName: string): boolean;
    getEffectiveBusVolume(busName?: string): number;

    registerBuffer(name: string, buffer: AudioBuffer | any): this;
    getBuffer(name: string): AudioBuffer | any | null;
    hasBuffer(name: string): boolean;
    loadSound(name: string, url: string): Promise<AudioBuffer>;
    createProceduralSound(name: string, options?: ProceduralSoundOptions): AudioBuffer | any;

    play2D(nameOrBuffer: string | AudioBuffer | any, options?: Play2DOptions): AudioPlaybackHandle;
    playOneShot(nameOrBuffer: string | AudioBuffer | any, options?: Play2DOptions): AudioPlaybackHandle;
    playMusic(nameOrBuffer: string | AudioBuffer | any, options?: Play2DOptions): AudioPlaybackHandle;
    stopMusic(): this;
    stopBus(busName: string): this;
    stopAll(): this;
    dispose(): void;
}

export interface AudioSourceOptions {
    sound?: string | AudioBuffer | null;
    bus?: string;
    spatial?: boolean;
    volume?: number;
    loop?: boolean;
    autoPlay?: boolean;
    playbackRate?: number;
    refDistance?: number;
    maxDistance?: number;
    rolloffFactor?: number;
    distanceModel?: 'linear' | 'inverse' | 'exponential';
}

export class AudioSourceComponent extends Component {
    sound: string | AudioBuffer | null;
    bus: string;
    spatial: boolean;
    volume: number;
    loop: boolean;
    autoPlay: boolean;
    playbackRate: number;
    refDistance: number;
    maxDistance: number;
    rolloffFactor: number;
    distanceModel: 'linear' | 'inverse' | 'exponential';
    audioObject: THREE.Audio | THREE.PositionalAudio | null;

    constructor(gameObject: GameObject, options?: AudioSourceOptions);

    get isPlaying(): boolean;
    get effectiveVolume(): number;

    setSound(nameOrBuffer: string | AudioBuffer | null): this;
    setVolume(volume: number): this;
    setBus(busName: string): this;
    play(soundOverride?: string | AudioBuffer | null): boolean;
    pause(): this;
    stop(): this;
}

export default AudioEngine;

