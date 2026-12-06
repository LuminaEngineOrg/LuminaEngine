// lumina/core/InputManager.js
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';

const DEFAULT_IGNORE_LOCK_SELECTORS = [
    'button',
    'input',
    'textarea',
    'select',
    'a',
    '[data-lumina-ui]'
];

export class InputManager {
    constructor(targetElement, options = {}) {
        this.keys = {};
        this.lastKeys = {};
        this.mouseButtons = {};
        this.lastMouseButtons = {};
        this.mouseDelta = { x: 0, y: 0 };
        this.scrollDelta = 0;
        this.lockElement = targetElement;
        this.mousePos = new THREE.Vector2(0, 0);

        this.enablePointerLock = options.enablePointerLock ?? true;
        this.preventContextMenu = options.preventContextMenu ?? true;
        this.ignoreLockSelectors = options.ignoreLockSelectors ?? DEFAULT_IGNORE_LOCK_SELECTORS;

        // Virtual / mobile input state
        this.joystickInput = { x: 0, y: 0 };
        this.touchDelta = { x: 0, y: 0 };
        this.isSprintingMobile = false;

        this.isPaused = false;
        this.isUIOpen = false;
        this.onPauseToggle = options.onPauseToggle ?? null;

        // Bound handlers for proper removal in dispose() and pointerlockchange
        this._onContextMenu = (e) => {
            if (this.preventContextMenu) e.preventDefault();
        };
        this._onKeyDown = (e) => { this.keys[e.code] = true; };
        this._onKeyUp = (e) => { this.keys[e.code] = false; };
        this._onMouseDown = (e) => { this.mouseButtons[e.button] = true; };
        this._onMouseUp = (e) => { this.mouseButtons[e.button] = false; };
        this._onWheel = (e) => { this.scrollDelta += Math.sign(e.deltaY); };
        this._onLockedMouseMove = this.onMouseMove.bind(this);
        this._onWindowMouseMove = (e) => {
            const w = Math.max(window.innerWidth, 1);
            const h = Math.max(window.innerHeight, 1);
            this.mousePos.x = (e.clientX / w) * 2 - 1;
            this.mousePos.y = -(e.clientY / h) * 2 + 1;
        };
        this._onClick = (e) => {
            if (!this.enablePointerLock) return;
            if (this._shouldIgnoreClick(e.target)) return;

            if (!this.isPaused && !this.isUIOpen && document.pointerLockElement !== this.lockElement) {
                this.lock();
            }
        };
        this._onPointerLockChange = () => {
            if (document.pointerLockElement === this.lockElement || document.pointerLockElement === document.body) {
                this.isPaused = false;
                if (typeof this.onPauseToggle === 'function') this.onPauseToggle(false);
                document.addEventListener('mousemove', this._onLockedMouseMove, false);
            } else {
                document.removeEventListener('mousemove', this._onLockedMouseMove, false);
                if (!this.isUIOpen && !this.isMobile() && !this.isPaused) {
                    this.setPaused(true);
                }
            }
        };

        this._attachListeners();
    }

    _attachListeners() {
        if (typeof document === 'undefined') return;

        document.addEventListener('contextmenu', this._onContextMenu, false);
        document.addEventListener('keydown', this._onKeyDown);
        document.addEventListener('keyup', this._onKeyUp);
        document.addEventListener('mousedown', this._onMouseDown);
        document.addEventListener('mouseup', this._onMouseUp);
        document.addEventListener('wheel', this._onWheel, { passive: true });
        document.addEventListener('click', this._onClick);
        document.addEventListener('pointerlockchange', this._onPointerLockChange);
        document.addEventListener('mousemove', this._onWindowMouseMove);
    }

    _shouldIgnoreClick(target) {
        if (!target || typeof target.closest !== 'function') return false;
        return this.ignoreLockSelectors.some((selector) => target.closest(selector) !== null);
    }

    setJoystickInput(x, y) {
        this.joystickInput.x = x;
        this.joystickInput.y = y;
    }

    addTouchDelta(dx, dy) {
        this.touchDelta.x += dx;
        this.touchDelta.y += dy;
    }

    emulateKey(code, pressed) {
        this.keys[code] = pressed;
    }

    setMobileSprint(isActive) {
        this.isSprintingMobile = isActive;
    }

    emulateMouseClick(button) {
        this.mouseButtons[button] = true;
        this.lastMouseButtons[button] = false;
    }

    emulateMouseHold(button, isDown) {
        this.mouseButtons[button] = isDown;
        if (!isDown) {
            this.lastMouseButtons[button] = false;
        }
    }

    isMobile() {
        if (typeof navigator === 'undefined') return false;
        return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)
            || (navigator.maxTouchPoints > 1);
    }

    lock() {
        if (!this.isMobile()) {
            this.lockElement?.requestPointerLock?.();
        } else {
            this.isPaused = false;
            if (typeof this.onPauseToggle === 'function') this.onPauseToggle(false);
        }
    }

    setPaused(paused) {
        this.isPaused = paused;
        if (typeof this.onPauseToggle === 'function') this.onPauseToggle(paused);
        if (paused && !this.isMobile() && typeof document !== 'undefined' && document.pointerLockElement) {
            document.exitPointerLock();
        }
    }

    onMouseMove(event) {
        if (this.isPaused || this.isUIOpen) return;
        this.mouseDelta.x += event.movementX;
        this.mouseDelta.y += event.movementY;
    }

    isKeyDown(key) {
        if (key === 'KeyW' && this.joystickInput.y < -0.3) return true;
        if (key === 'KeyS' && this.joystickInput.y > 0.3) return true;
        if (key === 'KeyA' && this.joystickInput.x < -0.3) return true;
        if (key === 'KeyD' && this.joystickInput.x > 0.3) return true;
        if (key === 'ShiftLeft' && this.isSprintingMobile) return true;
        return this.keys[key] || false;
    }

    wasKeyJustPressed(key) {
        return this.isKeyDown(key) && !this.lastKeys[key];
    }

    isMouseButtonDown(button) {
        return this.mouseButtons[button] || false;
    }

    wasMouseButtonJustPressed(button) {
        return this.isMouseButtonDown(button) && !this.lastMouseButtons[button];
    }

    getMouseDelta() {
        return {
            x: this.mouseDelta.x + this.touchDelta.x,
            y: this.mouseDelta.y + this.touchDelta.y
        };
    }

    getScrollDelta() {
        return this.scrollDelta;
    }

    isPointerLocked() {
        if (this.isMobile()) return !this.isPaused && !this.isUIOpen;
        if (typeof document === 'undefined') return false;
        return document.pointerLockElement === this.lockElement || document.pointerLockElement === document.body;
    }

    resetDeltas() {
        this.mouseDelta.x = 0;
        this.mouseDelta.y = 0;
        this.scrollDelta = 0;
        this.touchDelta.x = 0;
        this.touchDelta.y = 0;
    }

    lateUpdate() {
        this.lastKeys = { ...this.keys };
        this.lastMouseButtons = { ...this.mouseButtons };
        this.resetDeltas();
    }

    dispose() {
        if (typeof document === 'undefined') return;

        document.removeEventListener('contextmenu', this._onContextMenu, false);
        document.removeEventListener('keydown', this._onKeyDown);
        document.removeEventListener('keyup', this._onKeyUp);
        document.removeEventListener('mousedown', this._onMouseDown);
        document.removeEventListener('mouseup', this._onMouseUp);
        document.removeEventListener('wheel', this._onWheel);
        document.removeEventListener('click', this._onClick);
        document.removeEventListener('pointerlockchange', this._onPointerLockChange);
        document.removeEventListener('mousemove', this._onLockedMouseMove, false);
        document.removeEventListener('mousemove', this._onWindowMouseMove);
    }
}

export default InputManager;
