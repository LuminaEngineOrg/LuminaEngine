import type { EventBus } from './EventBus.js';

export interface TimeManagerOptions {
    fixedDeltaTime?: number;
    maxDeltaTime?: number;
    maxFixedSteps?: number;
    timeScale?: number;
    events?: EventBus;
}

export interface TimeStepResult {
    deltaTime: number;
    unscaledDeltaTime: number;
    fixedDeltaTime: number;
    fixedSteps: number;
    alpha: number;
}

export class TimeManager {
    fixedDeltaTime: number;
    maxDeltaTime: number;
    maxFixedSteps: number;
    deltaTime: number;
    unscaledDeltaTime: number;
    elapsedTime: number;
    unscaledElapsedTime: number;
    fixedTime: number;
    accumulator: number;
    alpha: number;
    frameCount: number;
    fixedStepCount: number;
    fps: number;

    constructor(options?: TimeManagerOptions);

    get timeScale(): number;
    set timeScale(value: number);
    get paused(): boolean;
    get effectiveTimeScale(): number;

    setTimeScale(scale: number): number;
    pause(): void;
    resume(): void;
    togglePause(): boolean;
    advance(rawDeltaSeconds: number): TimeStepResult;
    reset(): void;
}

export default TimeManager;

