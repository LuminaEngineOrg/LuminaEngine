// lumina/audio/AudioEngine.js
// Web Audio API & THREE.AudioListener sound system:
// - Mixer buses (master, music, sfx, ui + custom buses) with independent volume/mute
// - 2D audio, one-shots, background music & procedural synth buffer generator
// - 3D positional AudioSourceComponent bound to GameObject transforms
// - Graceful headless fallback for Node/SSR test environments
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';
import { Component } from '../core/Component.js';

function hasWebAudio() {
    return typeof globalThis !== 'undefined' &&
        (typeof globalThis.AudioContext === 'function' || typeof globalThis.webkitAudioContext === 'function');
}

function clamp01(v) {
    return Math.max(0, Math.min(1, Number.isFinite(v) ? v : 1));
}

export class AudioEngine {
    /**
     * @param {Object} [options]
     * @param {number} [options.masterVolume=1.0]
     * @param {Record<string, number>} [options.busVolumes] - Initial volumes for music/sfx/ui/etc.
     * @param {import('../core/EventBus.js').EventBus|null} [options.events=null]
     */
    constructor(options = {}) {
        this.events = options.events ?? null;
        this.supported = hasWebAudio();

        /** @type {THREE.AudioListener|null} */
        this.listener = null;
        /** @type {THREE.Camera|null} */
        this._attachedCamera = null;

        /** @type {Map<string, { name: string, volume: number, muted: boolean, gainNode: GainNode|null }>} */
        this._buses = new Map();
        /** @type {Map<string, any>} */
        this._buffers = new Map();
        /** @type {Set<any>} */
        this._activeHandles = new Set();
        /** @type {Set<AudioSourceComponent>} */
        this._sources = new Set();
        /** @type {any} */
        this._currentMusic = null;
        this._nextHandleId = 1;

        this._masterVolume = clamp01(options.masterVolume ?? 1.0);
        this._masterMuted = false;

        // Default mixer buses
        const defaults = {
            master: this._masterVolume,
            music: options.busVolumes?.music ?? 0.7,
            sfx: options.busVolumes?.sfx ?? 1.0,
            ui: options.busVolumes?.ui ?? 0.85,
            ...(options.busVolumes ?? {})
        };

        for (const [name, vol] of Object.entries(defaults)) {
            this.createBus(name, vol);
        }
    }

    /**
     * Lazily initialize THREE.AudioListener (only when Web Audio API exists).
     */
    ensureListener() {
        if (!this.supported) return null;
        if (!this.listener) {
            this.listener = new THREE.AudioListener();
            this._syncMasterGain();
            if (this._attachedCamera && !this._attachedCamera.children.includes(this.listener)) {
                this._attachedCamera.add(this.listener);
            }
            // Wire bus GainNodes into listener.gain
            const ctx = this.listener.context;
            for (const [name, bus] of this._buses) {
                if (name === 'master') continue;
                if (!bus.gainNode && ctx) {
                    bus.gainNode = ctx.createGain();
                    bus.gainNode.connect(this.listener.getInput());
                    this._syncBusGain(bus);
                }
            }
        }
        return this.listener;
    }

    get context() {
        return this.listener?.context ?? null;
    }

    /**
     * Resume a suspended AudioContext (call on user interaction in browsers).
     */
    async unlock() {
        const listener = this.ensureListener();
        const ctx = listener?.context;
        if (ctx && ctx.state === 'suspended') {
            try {
                await ctx.resume();
            } catch {
                // Ignored if blocked by autoplay policy
            }
        }
        return ctx?.state ?? 'headless';
    }

    /**
     * Attach the 3D AudioListener to the currently active Three.js camera.
     * @param {THREE.Camera|null} threeCamera
     */
    attachToCamera(threeCamera) {
        if (this._attachedCamera === threeCamera) return this;
        if (this.listener && this._attachedCamera) {
            this._attachedCamera.remove(this.listener);
        }
        this._attachedCamera = threeCamera ?? null;
        if (this.listener && this._attachedCamera) {
            this._attachedCamera.add(this.listener);
        }
        return this;
    }

    // --- Mixer Buses ---

    createBus(name, volume = 1.0) {
        const key = String(name).toLowerCase();
        if (this._buses.has(key)) {
            return this._buses.get(key);
        }
        let gainNode = null;
        if (key !== 'master' && this.listener?.context) {
            gainNode = this.listener.context.createGain();
            gainNode.connect(this.listener.getInput());
        }
        const bus = { name: key, volume: clamp01(volume), muted: false, gainNode };
        this._buses.set(key, bus);
        this._syncBusGain(bus);
        return bus;
    }

    getBusNames() {
        return [...this._buses.keys()];
    }

    setMasterVolume(volume) {
        this._masterVolume = clamp01(volume);
        const masterBus = this._buses.get('master');
        if (masterBus) masterBus.volume = this._masterVolume;
        this._syncMasterGain();
        this._refreshAllSourceVolumes();
        this.events?.emit('audio:volumeChange', { bus: 'master', volume: this._masterVolume });
        return this;
    }

    getMasterVolume() {
        return this._masterVolume;
    }

    mute() {
        this._masterMuted = true;
        const masterBus = this._buses.get('master');
        if (masterBus) masterBus.muted = true;
        this._syncMasterGain();
        this._refreshAllSourceVolumes();
        return this;
    }

    unmute() {
        this._masterMuted = false;
        const masterBus = this._buses.get('master');
        if (masterBus) masterBus.muted = false;
        this._syncMasterGain();
        this._refreshAllSourceVolumes();
        return this;
    }

    isMuted() {
        return this._masterMuted;
    }

    setBusVolume(busName, volume) {
        const key = String(busName).toLowerCase();
        if (key === 'master') return this.setMasterVolume(volume);
        const bus = this._buses.get(key) ?? this.createBus(key, volume);
        bus.volume = clamp01(volume);
        this._syncBusGain(bus);
        this._refreshAllSourceVolumes();
        this.events?.emit('audio:volumeChange', { bus: key, volume: bus.volume });
        return this;
    }

    getBusVolume(busName) {
        const key = String(busName).toLowerCase();
        if (key === 'master') return this._masterVolume;
        return this._buses.get(key)?.volume ?? 1.0;
    }

    muteBus(busName) {
        const key = String(busName).toLowerCase();
        if (key === 'master') return this.mute();
        const bus = this._buses.get(key) ?? this.createBus(key, 1.0);
        bus.muted = true;
        this._syncBusGain(bus);
        this._refreshAllSourceVolumes();
        return this;
    }

    unmuteBus(busName) {
        const key = String(busName).toLowerCase();
        if (key === 'master') return this.unmute();
        const bus = this._buses.get(key) ?? this.createBus(key, 1.0);
        bus.muted = false;
        this._syncBusGain(bus);
        this._refreshAllSourceVolumes();
        return this;
    }

    isBusMuted(busName) {
        const key = String(busName).toLowerCase();
        if (key === 'master') return this._masterMuted;
        return Boolean(this._buses.get(key)?.muted);
    }

    /**
     * Effective linear gain [0..1] combining master and bus volume/mute flags.
     */
    getEffectiveBusVolume(busName = 'sfx') {
        if (this._masterMuted) return 0;
        const key = String(busName).toLowerCase();
        if (key === 'master') return this._masterVolume;
        const bus = this._buses.get(key);
        if (!bus) return this._masterVolume;
        if (bus.muted) return 0;
        return this._masterVolume * bus.volume;
    }

    _syncMasterGain() {
        if (this.listener) {
            this.listener.setMasterVolume(this._masterMuted ? 0 : this._masterVolume);
        }
    }

    _syncBusGain(bus) {
        if (bus?.gainNode) {
            bus.gainNode.gain.value = bus.muted ? 0 : bus.volume;
        }
    }

    _refreshAllSourceVolumes() {
        for (const handle of this._activeHandles) {
            handle._applyGain?.();
        }
        for (const source of this._sources) {
            source._syncVolume?.();
        }
    }

    // --- Buffers & Procedural Synth ---

    registerBuffer(name, buffer) {
        this._buffers.set(name, buffer);
        return this;
    }

    getBuffer(name) {
        return this._buffers.get(name) ?? null;
    }

    hasBuffer(name) {
        return this._buffers.has(name);
    }

    /**
     * Load an audio file via THREE.AudioLoader and register it under `name`.
     * @param {string} name
     * @param {string} url
     * @returns {Promise<AudioBuffer>}
     */
    loadSound(name, url) {
        if (this._buffers.has(name)) {
            return Promise.resolve(this._buffers.get(name));
        }
        return new Promise((resolve, reject) => {
            const loader = new THREE.AudioLoader();
            loader.load(
                url,
                (buffer) => {
                    this._buffers.set(name, buffer);
                    resolve(buffer);
                },
                undefined,
                reject
            );
        });
    }

    /**
     * Synthesize a procedural waveform AudioBuffer (sine, square, triangle, sawtooth, noise)
     * with pitch slide & exponential decay. Useful for UI clicks, lasers, footsteps, and tests.
     * @param {string} name
     * @param {Object} [options]
     * @param {number} [options.frequency=440]
     * @param {number} [options.endFrequency]
     * @param {number} [options.duration=0.25]
     * @param {'sine'|'square'|'triangle'|'sawtooth'|'noise'} [options.type='sine']
     * @param {number} [options.gain=0.35]
     */
    createProceduralSound(name, options = {}) {
        const frequency = options.frequency ?? 440;
        const endFrequency = options.endFrequency ?? frequency;
        const duration = Math.max(options.duration ?? 0.25, 0.02);
        const type = options.type ?? 'sine';
        const gain = clamp01(options.gain ?? 0.35);

        const listener = this.ensureListener();
        const ctx = listener?.context;
        if (!ctx) {
            // Headless lightweight procedural descriptor
            const mockBuffer = {
                procedural: true,
                name,
                duration,
                frequency,
                endFrequency,
                type,
                sampleRate: 44100,
                numberOfChannels: 1
            };
            this._buffers.set(name, mockBuffer);
            return mockBuffer;
        }

        const sampleRate = ctx.sampleRate || 44100;
        const length = Math.max(1, Math.floor(sampleRate * duration));
        const buffer = ctx.createBuffer(1, length, sampleRate);
        const data = buffer.getChannelData(0);

        let phase = 0;
        for (let i = 0; i < length; i++) {
            const t = i / length;
            const freq = frequency + (endFrequency - frequency) * t;
            phase += (2 * Math.PI * freq) / sampleRate;

            let sample = 0;
            if (type === 'sine') {
                sample = Math.sin(phase);
            } else if (type === 'square') {
                sample = Math.sin(phase) >= 0 ? 1 : -1;
            } else if (type === 'triangle') {
                sample = (2 / Math.PI) * Math.asin(Math.sin(phase));
            } else if (type === 'sawtooth') {
                sample = 2 * ((phase / (2 * Math.PI)) % 1) - 1;
            } else if (type === 'noise') {
                sample = Math.random() * 2 - 1;
            }

            // Smooth attack (5%) and exponential release
            const attack = Math.min(1, t / 0.05);
            const env = attack * Math.pow(1 - t, 1.6);
            data[i] = sample * env * gain;
        }

        this._buffers.set(name, buffer);
        return buffer;
    }

    // --- 2D Playback ---

    /**
     * Play a 2D sound on a mixer bus.
     * @param {string|AudioBuffer} nameOrBuffer
     * @param {Object} [options]
     * @param {string} [options.bus='sfx']
     * @param {number} [options.volume=1.0]
     * @param {boolean} [options.loop=false]
     * @param {number} [options.playbackRate=1.0]
     * @param {number} [options.detune=0]
     */
    play2D(nameOrBuffer, options = {}) {
        const buffer = typeof nameOrBuffer === 'string' ? this._buffers.get(nameOrBuffer) : nameOrBuffer;
        const busName = String(options.bus ?? 'sfx').toLowerCase();
        if (!this._buses.has(busName)) this.createBus(busName, 1.0);

        const id = this._nextHandleId++;
        const baseVolume = clamp01(options.volume ?? 1.0);
        const loop = Boolean(options.loop ?? false);
        const playbackRate = options.playbackRate ?? 1.0;

        let threeAudio = null;
        let isPlaying = false;

        const listener = this.ensureListener();
        if (listener && buffer && typeof buffer.getChannelData === 'function') {
            threeAudio = new THREE.Audio(listener);
            threeAudio.setBuffer(buffer);
            threeAudio.setLoop(loop);
            threeAudio.setPlaybackRate(playbackRate);
            if (options.detune && typeof threeAudio.setDetune === 'function') {
                threeAudio.setDetune(options.detune);
            }
            const busObj = this._buses.get(busName);
            if (busObj?.gainNode) {
                threeAudio.gain.disconnect();
                threeAudio.gain.connect(busObj.gainNode);
            }
            threeAudio.setVolume(baseVolume);
            try {
                threeAudio.play();
                isPlaying = true;
            } catch {
                isPlaying = false;
            }
        } else if (buffer) {
            isPlaying = true;
        }

        const handle = {
            id,
            name: typeof nameOrBuffer === 'string' ? nameOrBuffer : (buffer?.name ?? 'buffer'),
            bus: busName,
            volume: baseVolume,
            loop,
            playbackRate,
            get isPlaying() {
                return threeAudio ? threeAudio.isPlaying : isPlaying;
            },
            get effectiveVolume() {
                return handle.volume * self.getEffectiveBusVolume(handle.bus);
            },
            _applyGain: () => {
                if (threeAudio) {
                    threeAudio.setVolume(handle.volume);
                }
            },
            setVolume: (v) => {
                handle.volume = clamp01(v);
                handle._applyGain();
            },
            pause: () => {
                isPlaying = false;
                if (threeAudio?.isPlaying) threeAudio.pause();
            },
            stop: () => {
                isPlaying = false;
                if (threeAudio?.isPlaying) threeAudio.stop();
                threeAudio?.disconnect?.();
                this._activeHandles.delete(handle);
                if (this._currentMusic === handle) this._currentMusic = null;
            }
        };

        const self = this;

        if (threeAudio && !loop) {
            threeAudio.onEnded = () => {
                isPlaying = false;
                this._activeHandles.delete(handle);
            };
        }

        this._activeHandles.add(handle);
        this.events?.emit('audio:play', { id, name: handle.name, bus: busName, spatial: false });
        return handle;
    }

    playOneShot(nameOrBuffer, options = {}) {
        return this.play2D(nameOrBuffer, { ...options, loop: false });
    }

    playMusic(nameOrBuffer, options = {}) {
        if (this._currentMusic) {
            this._currentMusic.stop();
            this._currentMusic = null;
        }
        const handle = this.play2D(nameOrBuffer, {
            bus: 'music',
            loop: true,
            volume: 0.65,
            ...options
        });
        this._currentMusic = handle;
        return handle;
    }

    stopMusic() {
        if (this._currentMusic) {
            this._currentMusic.stop();
            this._currentMusic = null;
        }
        return this;
    }

    stopBus(busName) {
        const key = String(busName).toLowerCase();
        for (const handle of [...this._activeHandles]) {
            if (handle.bus === key) handle.stop();
        }
        for (const src of this._sources) {
            if (src.bus === key) src.stop();
        }
        return this;
    }

    stopAll() {
        for (const handle of [...this._activeHandles]) {
            handle.stop();
        }
        for (const src of this._sources) {
            src.stop();
        }
        this._currentMusic = null;
        return this;
    }

    _registerSource(source) {
        this._sources.add(source);
    }

    _unregisterSource(source) {
        this._sources.delete(source);
    }

    dispose() {
        this.stopAll();
        if (this.listener && this._attachedCamera) {
            this._attachedCamera.remove(this.listener);
        }
        for (const bus of this._buses.values()) {
            bus.gainNode?.disconnect?.();
            bus.gainNode = null;
        }
        if (this.listener?.context && typeof this.listener.context.close === 'function') {
            this.listener.context.close().catch(() => {});
        }
        this.listener = null;
        this._attachedCamera = null;
        this._buffers.clear();
        this._activeHandles.clear();
        this._sources.clear();
    }
}

/**
 * Component that plays 2D or 3D positional audio attached to a GameObject's transform.
 */
export class AudioSourceComponent extends Component {
    /**
     * @param {import('../core/GameObject.js').GameObject} gameObject
     * @param {Object} [options]
     * @param {string|AudioBuffer|null} [options.sound=null] - Registered sound name or AudioBuffer
     * @param {string} [options.bus='sfx']
     * @param {boolean} [options.spatial=true] - Use 3D THREE.PositionalAudio when true
     * @param {number} [options.volume=1.0]
     * @param {boolean} [options.loop=false]
     * @param {boolean} [options.autoPlay=false]
     * @param {number} [options.playbackRate=1.0]
     * @param {number} [options.refDistance=2.0]
     * @param {number} [options.maxDistance=50.0]
     * @param {number} [options.rolloffFactor=1.0]
     * @param {'linear'|'inverse'|'exponential'} [options.distanceModel='inverse']
     */
    constructor(gameObject, options = {}) {
        super(gameObject);
        this.sound = options.sound ?? null;
        this.bus = String(options.bus ?? 'sfx').toLowerCase();
        this.spatial = options.spatial ?? true;
        this.volume = clamp01(options.volume ?? 1.0);
        this.loop = Boolean(options.loop ?? false);
        this.autoPlay = Boolean(options.autoPlay ?? false);
        this.playbackRate = options.playbackRate ?? 1.0;
        this.refDistance = options.refDistance ?? 2.0;
        this.maxDistance = options.maxDistance ?? 50.0;
        this.rolloffFactor = options.rolloffFactor ?? 1.0;
        this.distanceModel = options.distanceModel ?? 'inverse';

        /** @type {THREE.Audio|THREE.PositionalAudio|null} */
        this.audioObject = null;
        this._isPlaying = false;
    }

    get isPlaying() {
        return this.audioObject ? this.audioObject.isPlaying : this._isPlaying;
    }

    get effectiveVolume() {
        const audio = this.engine?.audio;
        return audio ? this.volume * audio.getEffectiveBusVolume(this.bus) : this.volume;
    }

    start() {
        this.engine?.audio?._registerSource(this);
        if (this.autoPlay && this.sound) {
            this.play();
        }
    }

    _ensureAudioObject() {
        const audioEngine = this.engine?.audio;
        if (!audioEngine) return null;
        const listener = audioEngine.ensureListener();
        if (!listener) return null;

        if (!this.audioObject) {
            this.audioObject = this.spatial
                ? new THREE.PositionalAudio(listener)
                : new THREE.Audio(listener);

            if (this.spatial) {
                this.audioObject.setRefDistance(this.refDistance);
                this.audioObject.setMaxDistance(this.maxDistance);
                this.audioObject.setRolloffFactor(this.rolloffFactor);
                this.audioObject.setDistanceModel(this.distanceModel);
                this.gameObject?.transform.add(this.audioObject);
            }

            this._routeToBus();
        }
        return this.audioObject;
    }

    _routeToBus() {
        const audioEngine = this.engine?.audio;
        if (!audioEngine || !this.audioObject) return;
        const busObj = audioEngine._buses.get(this.bus) ?? audioEngine.createBus(this.bus, 1.0);
        if (busObj?.gainNode) {
            this.audioObject.gain.disconnect();
            this.audioObject.gain.connect(busObj.gainNode);
        }
    }

    _syncVolume() {
        if (this.audioObject) {
            this.audioObject.setVolume(this.volume);
        }
    }

    setSound(nameOrBuffer) {
        this.sound = nameOrBuffer;
        return this;
    }

    setVolume(volume) {
        this.volume = clamp01(volume);
        this._syncVolume();
        return this;
    }

    setBus(busName) {
        this.bus = String(busName).toLowerCase();
        this._routeToBus();
        this._syncVolume();
        return this;
    }

    play(soundOverride = null) {
        if (soundOverride) this.sound = soundOverride;
        const audioEngine = this.engine?.audio;
        const buffer = typeof this.sound === 'string'
            ? audioEngine?.getBuffer(this.sound)
            : this.sound;

        if (!buffer) return false;

        const node = this._ensureAudioObject();
        if (node && typeof buffer.getChannelData === 'function') {
            if (node.isPlaying) node.stop();
            node.setBuffer(buffer);
            node.setLoop(this.loop);
            node.setPlaybackRate(this.playbackRate);
            node.setVolume(this.volume);
            try {
                node.play();
                this._isPlaying = true;
            } catch {
                this._isPlaying = false;
            }
        } else {
            this._isPlaying = true;
        }

        this.gameObject?.emit('audio:play', {
            sound: typeof this.sound === 'string' ? this.sound : 'buffer',
            spatial: this.spatial,
            bus: this.bus,
            source: this
        });
        return true;
    }

    pause() {
        this._isPlaying = false;
        if (this.audioObject?.isPlaying) this.audioObject.pause();
        return this;
    }

    stop() {
        this._isPlaying = false;
        if (this.audioObject?.isPlaying) this.audioObject.stop();
        return this;
    }

    onDestroy() {
        this.stop();
        if (this.audioObject) {
            if (this.audioObject.parent) {
                this.audioObject.parent.remove(this.audioObject);
            }
            this.audioObject.disconnect?.();
            this.audioObject = null;
        }
        this.engine?.audio?._unregisterSource(this);
    }
}

export default AudioEngine;

