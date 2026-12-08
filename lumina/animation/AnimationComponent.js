// lumina/animation/AnimationComponent.js
// Skeletal & property animation wrapper around THREE.AnimationMixer with state blending,
// crossfades, and keyframe event triggers.
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';
import { Component } from '../core/Component.js';

export class AnimationComponent extends Component {
    /**
     * @param {import('../core/GameObject.js').GameObject} gameObject
     * @param {Object} [options]
     * @param {THREE.Object3D} [options.root] - Root Object3D for AnimationMixer (defaults to gameObject.transform)
     * @param {THREE.AnimationClip[]} [options.clips] - Initial AnimationClips to register (e.g., gltf.animations)
     * @param {string|null} [options.autoPlay=null] - Clip or state name to play automatically on start()
     * @param {number} [options.timeScale=1.0] - Global playback speed multiplier
     * @param {boolean} [options.useUnscaledTime=false]
     */
    constructor(gameObject, options = {}) {
        super(gameObject);
        this.root = options.root ?? gameObject.transform;
        this.mixer = new THREE.AnimationMixer(this.root);
        this.mixer.timeScale = options.timeScale ?? 1.0;
        this.useUnscaledTime = Boolean(options.useUnscaledTime ?? false);
        this.autoPlay = options.autoPlay ?? null;
        this.isPaused = false;

        /** @type {Map<string, THREE.AnimationClip>} */
        this._clips = new Map();
        /** @type {Map<string, THREE.AnimationAction>} */
        this._actions = new Map();
        /** @type {Map<string, { clip: string, loop: number, repetitions: number, speed: number, fadeDuration: number, clampWhenFinished: boolean }>} */
        this._states = new Map();
        /** @type {Map<string, Array<{ time: number, eventName: string, payload: any }>>} */
        this._keyframeEvents = new Map();
        /** @type {Map<string, number>} */
        this._prevActionTimes = new Map();

        /** @type {string|null} */
        this._currentClip = null;
        /** @type {string|null} */
        this._currentState = null;

        this._onMixerLoop = (e) => {
            const clipName = this._findActionName(e.action);
            const payload = { clip: clipName, action: e.action, loopDelta: e.loopDelta, component: this };
            this.gameObject?.emit('animation:loop', payload);
            this.engine?.emit('animation:loop', payload);
        };
        this._onMixerFinished = (e) => {
            const clipName = this._findActionName(e.action);
            const payload = { clip: clipName, action: e.action, direction: e.direction, component: this };
            this.gameObject?.emit('animation:finished', payload);
            this.engine?.emit('animation:finished', payload);
        };

        this.mixer.addEventListener('loop', this._onMixerLoop);
        this.mixer.addEventListener('finished', this._onMixerFinished);

        if (Array.isArray(options.clips)) {
            this.addClips(options.clips);
        }
    }

    get currentClip() {
        return this._currentClip;
    }

    get currentState() {
        return this._currentState;
    }

    get timeScale() {
        return this.mixer.timeScale;
    }

    set timeScale(value) {
        this.mixer.timeScale = Number.isFinite(value) ? value : 1.0;
    }

    start() {
        if (this.autoPlay) {
            if (this._states.has(this.autoPlay)) {
                this.setState(this.autoPlay, 0);
            } else if (this._clips.has(this.autoPlay)) {
                this.play(this.autoPlay, { fadeIn: 0 });
            }
        }
    }

    /**
     * Register a THREE.AnimationClip under its name (or an explicit alias).
     * @param {THREE.AnimationClip} clip
     * @param {string} [name]
     */
    addClip(clip, name = null) {
        if (!clip) throw new TypeError('AnimationComponent.addClip: clip is required.');
        const key = name || clip.name || `clip_${this._clips.size}`;
        this._clips.set(key, clip);
        const action = this.mixer.clipAction(clip);
        this._actions.set(key, action);
        return action;
    }

    /**
     * Register an array of THREE.AnimationClip objects (e.g., from GLTF).
     * @param {THREE.AnimationClip[]} clips
     */
    addClips(clips) {
        if (!Array.isArray(clips)) return this;
        for (const clip of clips) {
            if (clip) this.addClip(clip);
        }
        return this;
    }

    removeClip(name) {
        const action = this._actions.get(name);
        const clip = this._clips.get(name);
        if (action) {
            action.stop();
            this.mixer.uncacheAction(clip, this.root);
        }
        if (clip) {
            this.mixer.uncacheClip(clip);
        }
        this._actions.delete(name);
        this._clips.delete(name);
        this._prevActionTimes.delete(name);
        this._keyframeEvents.delete(name);
        if (this._currentClip === name) this._currentClip = null;
        return this;
    }

    getClip(name) {
        return this._clips.get(name) ?? null;
    }

    getAction(name) {
        return this._actions.get(name) ?? null;
    }

    getClipNames() {
        return [...this._clips.keys()];
    }

    // --- State Machine ---

    /**
     * Define a named animation state with default playback and crossfade settings.
     * @param {string} stateName
     * @param {Object} config
     * @param {string} config.clip
     * @param {number} [config.loop=THREE.LoopRepeat]
     * @param {number} [config.repetitions=Infinity]
     * @param {number} [config.speed=1.0]
     * @param {number} [config.fadeDuration=0.25]
     * @param {boolean} [config.clampWhenFinished=false]
     */
    defineState(stateName, config) {
        if (!stateName || !config?.clip) {
            throw new Error('AnimationComponent.defineState: stateName and config.clip are required.');
        }
        this._states.set(stateName, {
            clip: config.clip,
            loop: config.loop ?? THREE.LoopRepeat,
            repetitions: config.repetitions ?? Infinity,
            speed: config.speed ?? 1.0,
            fadeDuration: config.fadeDuration ?? 0.25,
            clampWhenFinished: Boolean(config.clampWhenFinished ?? false)
        });
        return this;
    }

    /**
     * Transition to a defined state with automatic crossfade.
     * @param {string} stateName
     * @param {number} [fadeDurationOverride]
     * @param {boolean} [force=false]
     */
    setState(stateName, fadeDurationOverride = undefined, force = false) {
        const state = this._states.get(stateName);
        if (!state) {
            throw new Error(`AnimationComponent.setState: Unknown state "${stateName}".`);
        }
        if (!force && this._currentState === stateName) {
            return this._actions.get(state.clip) ?? null;
        }

        const prevState = this._currentState;
        const fade = fadeDurationOverride ?? state.fadeDuration;
        this._currentState = stateName;

        let action;
        if (this._currentClip && this._currentClip !== state.clip && fade > 0) {
            action = this.crossFadeTo(state.clip, fade, {
                loop: state.loop,
                repetitions: state.repetitions,
                timeScale: state.speed,
                clampWhenFinished: state.clampWhenFinished
            });
        } else {
            action = this.play(state.clip, {
                fadeIn: fade,
                loop: state.loop,
                repetitions: state.repetitions,
                timeScale: state.speed,
                clampWhenFinished: state.clampWhenFinished
            });
        }

        const payload = { from: prevState, to: stateName, clip: state.clip, fadeDuration: fade, component: this };
        this.gameObject?.emit('animation:stateChange', payload);
        this.engine?.emit('animation:stateChange', payload);
        return action;
    }

    // --- Direct Playback & Blending ---

    /**
     * Play a registered animation clip.
     */
    play(name, options = {}) {
        const action = this._actions.get(name);
        if (!action) {
            throw new Error(`AnimationComponent.play: Clip "${name}" is not registered.`);
        }

        const {
            fadeIn = 0.0,
            loop = THREE.LoopRepeat,
            repetitions = Infinity,
            clampWhenFinished = false,
            timeScale = 1.0,
            weight = 1.0,
            startAt = 0,
            reset = true,
            stopOthers = false
        } = options;

        if (stopOthers) {
            for (const [otherName, otherAction] of this._actions) {
                if (otherName !== name) otherAction.stop();
            }
        }

        if (reset) action.reset();
        action.enabled = true;
        action.setLoop(loop, repetitions);
        action.clampWhenFinished = clampWhenFinished;
        action.setEffectiveTimeScale(timeScale);
        action.setEffectiveWeight(weight);
        if (startAt > 0) action.time = startAt;

        if (fadeIn > 0) {
            action.fadeIn(fadeIn);
        }
        action.play();

        this._currentClip = name;
        this._prevActionTimes.set(name, action.time);

        const payload = { clip: name, action, component: this };
        this.gameObject?.emit('animation:start', payload);
        this.engine?.emit('animation:start', payload);
        return action;
    }

    /**
     * Smoothly crossfade from the currently active clip to `targetName`.
     */
    crossFadeTo(targetName, duration = 0.25, options = {}) {
        const toAction = this._actions.get(targetName);
        if (!toAction) {
            throw new Error(`AnimationComponent.crossFadeTo: Clip "${targetName}" is not registered.`);
        }

        const fromName = this._currentClip;
        const fromAction = fromName ? this._actions.get(fromName) : null;

        const {
            loop = THREE.LoopRepeat,
            repetitions = Infinity,
            clampWhenFinished = false,
            timeScale = 1.0,
            weight = 1.0,
            warp = false
        } = options;

        toAction.reset();
        toAction.enabled = true;
        toAction.setLoop(loop, repetitions);
        toAction.clampWhenFinished = clampWhenFinished;
        toAction.setEffectiveTimeScale(timeScale);
        toAction.setEffectiveWeight(weight);
        toAction.play();

        if (fromAction && fromAction !== toAction && fromAction.isRunning()) {
            fromAction.crossFadeTo(toAction, Math.max(duration, 0.001), Boolean(warp));
        } else if (duration > 0) {
            toAction.fadeIn(duration);
        }

        this._currentClip = targetName;
        this._prevActionTimes.set(targetName, toAction.time);

        const payload = { from: fromName, to: targetName, duration, component: this };
        this.gameObject?.emit('animation:crossfade', payload);
        this.engine?.emit('animation:crossfade', payload);
        return toAction;
    }

    setWeight(name, weight) {
        const action = this._actions.get(name);
        if (action) {
            action.enabled = true;
            action.setEffectiveWeight(Math.max(0, Math.min(1, weight)));
        }
        return this;
    }

    setTimeScale(scale) {
        this.timeScale = scale;
        return this;
    }

    seek(name, timeSec) {
        const action = this._actions.get(name);
        if (action) {
            action.time = Math.max(0, timeSec);
            this._prevActionTimes.set(name, action.time);
            this.mixer.update(0);
        }
        return this;
    }

    stop(name = null) {
        if (name) {
            const action = this._actions.get(name);
            if (action) action.stop();
            if (this._currentClip === name) this._currentClip = null;
        } else {
            this.stopAll();
        }
        return this;
    }

    stopAll() {
        this.mixer.stopAllAction();
        this._currentClip = null;
        this._currentState = null;
        this._prevActionTimes.clear();
        return this;
    }

    pause() {
        this.isPaused = true;
        return this;
    }

    resume() {
        this.isPaused = false;
        return this;
    }

    // --- Keyframe Events ---

    /**
     * Register an event to fire whenever `clipName` crosses `timeSec` during playback.
     * @param {string} clipName
     * @param {number} timeSec
     * @param {string} eventName
     * @param {any} [payload=null]
     */
    addKeyframeEvent(clipName, timeSec, eventName, payload = null) {
        let list = this._keyframeEvents.get(clipName);
        if (!list) {
            list = [];
            this._keyframeEvents.set(clipName, list);
        }
        list.push({ time: Math.max(0, timeSec), eventName, payload });
        list.sort((a, b) => a.time - b.time);
        return this;
    }

    removeKeyframeEvent(clipName, eventName = null) {
        if (!eventName) {
            this._keyframeEvents.delete(clipName);
            return this;
        }
        const list = this._keyframeEvents.get(clipName);
        if (list) {
            const filtered = list.filter(ev => ev.eventName !== eventName);
            if (filtered.length > 0) this._keyframeEvents.set(clipName, filtered);
            else this._keyframeEvents.delete(clipName);
        }
        return this;
    }

    _checkKeyframeEvents() {
        for (const [clipName, events] of this._keyframeEvents) {
            const action = this._actions.get(clipName);
            const clip = this._clips.get(clipName);
            if (!action || !clip || !action.isRunning() || action.getEffectiveWeight() <= 1e-4) continue;

            const duration = clip.duration;
            if (duration <= 0) continue;

            const prevTime = this._prevActionTimes.get(clipName) ?? 0;
            const currTime = action.time;
            const wrapped = currTime < prevTime;

            for (const ev of events) {
                const t = Math.min(ev.time, duration);
                const crossed = wrapped
                    ? (t > prevTime && t <= duration) || (t >= 0 && t <= currTime)
                    : (t > prevTime && t <= currTime) || (prevTime === 0 && t === 0 && currTime > 0);

                if (crossed) {
                    const data = {
                        clip: clipName,
                        eventName: ev.eventName,
                        time: ev.time,
                        actualTime: currTime,
                        payload: ev.payload,
                        gameObject: this.gameObject,
                        component: this
                    };

                    // Notify sibling components with onKeyframe()
                    if (this.gameObject) {
                        for (const comp of this.gameObject.components) {
                            if (comp.enabled && typeof comp.onKeyframe === 'function') {
                                comp.onKeyframe(data);
                            }
                        }
                        this.gameObject.emit('animation:keyframe', data);
                        this.gameObject.emit(`animation:keyframe:${ev.eventName}`, data);
                    }
                    this.engine?.emit('animation:keyframe', data);
                }
            }

            this._prevActionTimes.set(clipName, currTime);
        }
    }

    _findActionName(targetAction) {
        for (const [name, action] of this._actions) {
            if (action === targetAction) return name;
        }
        return targetAction?.getClip?.()?.name ?? null;
    }

    update(deltaTime) {
        if (this.isPaused) return;
        const dt = this.useUnscaledTime && this.engine?.time
            ? this.engine.time.unscaledDeltaTime
            : deltaTime;
        if (!dt || dt <= 0) return;

        // Snapshot previous times for active actions that have keyframe listeners
        for (const clipName of this._keyframeEvents.keys()) {
            if (!this._prevActionTimes.has(clipName)) {
                const a = this._actions.get(clipName);
                if (a) this._prevActionTimes.set(clipName, a.time);
            }
        }

        this.mixer.update(dt);
        if (this._keyframeEvents.size > 0) {
            this._checkKeyframeEvents();
        }
    }

    onDestroy() {
        this.mixer.removeEventListener('loop', this._onMixerLoop);
        this.mixer.removeEventListener('finished', this._onMixerFinished);
        this.mixer.stopAllAction();
        this.mixer.uncacheRoot(this.root);
        this._actions.clear();
        this._clips.clear();
        this._states.clear();
        this._keyframeEvents.clear();
        this._prevActionTimes.clear();
    }
}

export default AnimationComponent;

