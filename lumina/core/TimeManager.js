// lumina/core/TimeManager.js
// Fixed-timestep accumulator, timeScale (pause / slow-motion) & frame timing
// author: Nazaryan A.K.
// github: @Sl1dee36

export class TimeManager {
    /**
     * @param {Object} [options]
     * @param {number} [options.fixedDeltaTime=1/60] - Fixed simulation step in seconds
     * @param {number} [options.maxDeltaTime=0.1] - Maximum frame delta clamp in seconds
     * @param {number} [options.maxFixedSteps=8] - Spiral-of-death cap on fixed steps per frame
     * @param {number} [options.timeScale=1] - Time multiplier (0 = paused, 0.5 = slow-motion, 2 = 2x speed)
     */
    constructor(options = {}) {
        this.fixedDeltaTime = Math.max(options.fixedDeltaTime ?? (1 / 60), 1e-5);
        this.maxDeltaTime = Math.max(options.maxDeltaTime ?? 0.1, 0);
        this.maxFixedSteps = Math.max(Math.floor(options.maxFixedSteps ?? 8), 1);
        this._timeScale = Math.max(options.timeScale ?? 1.0, 0);
        this._paused = false;

        this.deltaTime = 0;
        this.unscaledDeltaTime = 0;
        this.elapsedTime = 0;
        this.unscaledElapsedTime = 0;
        this.fixedTime = 0;
        this.accumulator = 0;
        this.alpha = 0;
        this.frameCount = 0;
        this.fixedStepCount = 0;
        this.fps = 0;

        this._events = options.events ?? null;
    }

    get timeScale() {
        return this._timeScale;
    }

    set timeScale(value) {
        this.setTimeScale(value);
    }

    get paused() {
        return this._paused;
    }

    get effectiveTimeScale() {
        return this._paused ? 0 : this._timeScale;
    }

    setTimeScale(scale) {
        const clamped = Number.isFinite(scale) ? Math.max(scale, 0) : 1.0;
        if (clamped === this._timeScale) return this._timeScale;
        const prev = this._timeScale;
        this._timeScale = clamped;
        this._events?.emit('time:scaleChanged', clamped, prev);
        return this._timeScale;
    }

    pause() {
        if (this._paused) return;
        this._paused = true;
        this._events?.emit('time:paused');
    }

    resume() {
        if (!this._paused) return;
        this._paused = false;
        this._events?.emit('time:resumed');
    }

    togglePause() {
        if (this._paused) this.resume();
        else this.pause();
        return this._paused;
    }

    /**
     * Advance timing by rawDeltaSeconds (in seconds) and compute how many fixed steps to run.
     * @param {number} rawDeltaSeconds
     * @returns {{ deltaTime: number, unscaledDeltaTime: number, fixedDeltaTime: number, fixedSteps: number, alpha: number }}
     */
    advance(rawDeltaSeconds) {
        let clampedRaw = Number.isFinite(rawDeltaSeconds) ? rawDeltaSeconds : 0;
        if (clampedRaw < 0) clampedRaw = 0;
        if (clampedRaw > this.maxDeltaTime) clampedRaw = this.maxDeltaTime;

        this.unscaledDeltaTime = clampedRaw;
        this.unscaledElapsedTime += clampedRaw;
        this.frameCount++;

        if (clampedRaw > 0) {
            const instantFps = 1 / clampedRaw;
            this.fps = this.fps === 0 ? instantFps : this.fps * 0.9 + instantFps * 0.1;
        }

        const scale = this.effectiveTimeScale;
        this.deltaTime = clampedRaw * scale;
        this.elapsedTime += this.deltaTime;

        let fixedSteps = 0;
        if (this.deltaTime > 0) {
            this.accumulator += this.deltaTime;

            while (this.accumulator >= this.fixedDeltaTime - 1e-9 && fixedSteps < this.maxFixedSteps) {
                this.accumulator = Math.max(0, this.accumulator - this.fixedDeltaTime);
                this.fixedTime += this.fixedDeltaTime;
                this.fixedStepCount++;
                fixedSteps++;
            }

            // Prevent runaway accumulator if maxFixedSteps was hit
            if (fixedSteps >= this.maxFixedSteps && this.accumulator > this.fixedDeltaTime) {
                this.accumulator = this.fixedDeltaTime;
            }
        }

        this.alpha = this.fixedDeltaTime > 0
            ? Math.min(Math.max(this.accumulator / this.fixedDeltaTime, 0), 1)
            : 0;

        return {
            deltaTime: this.deltaTime,
            unscaledDeltaTime: this.unscaledDeltaTime,
            fixedDeltaTime: this.fixedDeltaTime,
            fixedSteps,
            alpha: this.alpha
        };
    }

    reset() {
        this.deltaTime = 0;
        this.unscaledDeltaTime = 0;
        this.elapsedTime = 0;
        this.unscaledElapsedTime = 0;
        this.fixedTime = 0;
        this.accumulator = 0;
        this.alpha = 0;
        this.frameCount = 0;
        this.fixedStepCount = 0;
        this.fps = 0;
    }
}

export default TimeManager;

