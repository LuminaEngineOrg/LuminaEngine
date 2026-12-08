import type * as THREE from 'three';
import type { Component } from '../core/Component.js';
import type { GameObject } from '../core/GameObject.js';

export interface AnimationComponentOptions {
    root?: THREE.Object3D;
    clips?: THREE.AnimationClip[];
    autoPlay?: string | null;
    timeScale?: number;
    useUnscaledTime?: boolean;
}

export interface AnimationStateConfig {
    clip: string;
    loop?: THREE.AnimationActionLoopStyles;
    repetitions?: number;
    speed?: number;
    fadeDuration?: number;
    clampWhenFinished?: boolean;
}

export interface AnimationPlayOptions {
    fadeIn?: number;
    loop?: THREE.AnimationActionLoopStyles;
    repetitions?: number;
    clampWhenFinished?: boolean;
    timeScale?: number;
    weight?: number;
    startAt?: number;
    reset?: boolean;
    stopOthers?: boolean;
}

export interface AnimationCrossFadeOptions {
    loop?: THREE.AnimationActionLoopStyles;
    repetitions?: number;
    clampWhenFinished?: boolean;
    timeScale?: number;
    weight?: number;
    warp?: boolean;
}

export interface AnimationKeyframeEventData {
    clip: string;
    eventName: string;
    time: number;
    actualTime: number;
    payload: any;
    gameObject: GameObject | null;
    component: AnimationComponent;
}

export class AnimationComponent extends Component {
    root: THREE.Object3D;
    mixer: THREE.AnimationMixer;
    useUnscaledTime: boolean;
    autoPlay: string | null;
    isPaused: boolean;

    constructor(gameObject: GameObject, options?: AnimationComponentOptions);

    get currentClip(): string | null;
    get currentState(): string | null;
    get timeScale(): number;
    set timeScale(value: number);

    addClip(clip: THREE.AnimationClip, name?: string | null): THREE.AnimationAction;
    addClips(clips: THREE.AnimationClip[]): this;
    removeClip(name: string): this;
    getClip(name: string): THREE.AnimationClip | null;
    getAction(name: string): THREE.AnimationAction | null;
    getClipNames(): string[];

    defineState(stateName: string, config: AnimationStateConfig): this;
    setState(stateName: string, fadeDurationOverride?: number, force?: boolean): THREE.AnimationAction | null;

    play(name: string, options?: AnimationPlayOptions): THREE.AnimationAction;
    crossFadeTo(targetName: string, duration?: number, options?: AnimationCrossFadeOptions): THREE.AnimationAction;
    setWeight(name: string, weight: number): this;
    setTimeScale(scale: number): this;
    seek(name: string, timeSec: number): this;
    stop(name?: string | null): this;
    stopAll(): this;
    pause(): this;
    resume(): this;

    addKeyframeEvent(clipName: string, timeSec: number, eventName: string, payload?: any): this;
    removeKeyframeEvent(clipName: string, eventName?: string | null): this;
}

export default AnimationComponent;

