// lumina/core/InputManager.js
// Unified keyboard, mouse, touch, Canvas UI pointer routing, and native cursor capture/release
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

/**
 * @typedef {'locked' | 'ui' | 'system'} CursorMode
 */

export class InputManager {
    constructor(targetElement, options = {}) {
        this.keys = {};
        this.lastKeys = {};
        this.mouseButtons = {};
        this.lastMouseButtons = {};
        this.mouseDelta = { x: 0, y: 0 };
        this.scrollDelta = 0;
        this.lockElement = targetElement || null;
        this.mousePos = new THREE.Vector2(0, 0);
        this.cursorPos = { x: 0, y: 0 };
        this.pointerInside = false;

        this.enablePointerLock = options.enablePointerLock ?? true;
        this.autoHideSystemCursor = options.autoHideSystemCursor ?? true;
        this.preventContextMenu = options.preventContextMenu ?? true;
        this.ignoreLockSelectors = options.ignoreLockSelectors ?? DEFAULT_IGNORE_LOCK_SELECTORS;
        this.active = options.active ?? true;

        /** @type {CursorMode} */
        this.cursorMode = options.initialCursorMode ?? (this.active ? 'ui' : 'system');
        this.nativeCursorBridge = options.nativeCursorBridge ?? null;
        this.uiCanvas = options.uiCanvas ?? null;
        this.onCursorModeChange = options.onCursorModeChange ?? null;

        // Native cursor capture tracking (Tauri / OS bridge)
        this._nativeCaptured = false;
        this._pendingBrowserLock = false;
        this._lastClientX = null;
        this._lastClientY = null;
        this._expectWarp = null;
        this._warpInFlight = false;
        this._uiConsumedLastDown = false;
        this._originalCursorStyle = null;

        // Virtual / mobile input state
        this.joystickInput = { x: 0, y: 0 };
        this.touchDelta = { x: 0, y: 0 };
        this.isSprintingMobile = false;

        this.isPaused = false;
        this.isUIOpen = false;
        this.onPauseToggle = options.onPauseToggle ?? null;

        // Bound event handlers
        this._onContextMenu = (e) => {
            if (!this.preventContextMenu) return;
            if (!this.lockElement || e.target === this.lockElement) {
                e.preventDefault();
            }
        };

        this._onKeyDown = (e) => {
            if (!this.active) return;
            this.keys[e.code] = true;
        };

        this._onKeyUp = (e) => {
            this.keys[e.code] = false;
        };

        this._onMouseDown = (e) => {
            if (!this.active) return;
            const onTarget = !this.lockElement || e.target === this.lockElement || this.isPointerLocked();
            if (!onTarget) return;

            this._updatePointerCoords(e);

            // Route to Canvas UI first when in UI mode (or whenever UI is visible & pointer unlocked)
            if (this.uiCanvas && this.cursorMode !== 'locked') {
                const res = this.uiCanvas.handlePointerDown(this.cursorPos.x, this.cursorPos.y, e.button);
                if (res.consumed) {
                    this._uiConsumedLastDown = true;
                    return;
                }
            }

            this._uiConsumedLastDown = false;
            this.mouseButtons[e.button] = true;

            // Fulfill pending browser pointer lock on first user gesture
            if (this._pendingBrowserLock && e.button === 0 && this.cursorMode === 'locked') {
                this._requestBrowserPointerLock();
            }
        };

        this._onMouseUp = (e) => {
            this._updatePointerCoords(e);
            if (this.uiCanvas && (this.cursorMode !== 'locked' || this._uiConsumedLastDown)) {
                this.uiCanvas.handlePointerUp(this.cursorPos.x, this.cursorPos.y, e.button);
            }
            this._uiConsumedLastDown = false;
            this.mouseButtons[e.button] = false;
        };

        this._onWheel = (e) => {
            if (!this.active) return;
            if (this.lockElement && e.target !== this.lockElement && !this.isPointerLocked()) return;
            this.scrollDelta += Math.sign(e.deltaY);
        };

        this._onMouseEnter = (e) => {
            this.pointerInside = true;
            this._updatePointerCoords(e);
            this._syncCursorPresentation();
        };

        this._onMouseLeave = () => {
            this.pointerInside = false;
            this._lastClientX = null;
            this._lastClientY = null;
            this._syncCursorPresentation();
        };

        this._onWindowMouseMove = (e) => {
            const lockedBrowser = this._isBrowserPointerLocked();
            const lockedNative = this._nativeCaptured && this.cursorMode === 'locked';

            if (lockedBrowser) {
                if (this.active && !this.isPaused && !this.isUIOpen && this.cursorMode === 'locked') {
                    this.mouseDelta.x += e.movementX || 0;
                    this.mouseDelta.y += e.movementY || 0;
                } else if (this.active && this.cursorMode === 'ui' && this.uiCanvas) {
                    // Virtual cursor driven by locked relative deltas (seamless no-release UI)
                    this.cursorPos.x = Math.max(0, Math.min(this.uiCanvas.width, this.cursorPos.x + (e.movementX || 0)));
                    this.cursorPos.y = Math.max(0, Math.min(this.uiCanvas.height, this.cursorPos.y + (e.movementY || 0)));
                    this.uiCanvas.handlePointerMove(this.cursorPos.x, this.cursorPos.y);
                }
                return;
            }

            if (lockedNative) {
                if (!this.active || this.isPaused || this.isUIOpen) return;
                this._handleNativeLockedMouseMove(e);
                return;
            }

            // Standard pointer move (UI / system mode)
            this._updatePointerCoords(e);
            if (this.active && this.cursorMode === 'ui' && this.pointerInside && this.uiCanvas) {
                this.uiCanvas.handlePointerMove(this.cursorPos.x, this.cursorPos.y);
            }
        };

        this._onClick = (e) => {
            if (!this.active || !this.enablePointerLock) return;
            if (this._uiConsumedLastDown) return;
            if (this.lockElement && e.target !== this.lockElement) return;
            if (this._shouldIgnoreClick(e.target)) return;

            if (!this.isPaused && !this.isUIOpen && this.cursorMode === 'locked' && !this.isPointerLocked()) {
                this.captureCursor();
            } else if (!this.isPaused && !this.isUIOpen && this.cursorMode !== 'locked' && this.enablePointerLock) {
                // Only auto-capture if UI did not hit a widget
                if (this.uiCanvas && this.uiCanvas.hitTest(this.cursorPos.x, this.cursorPos.y, true)) {
                    return;
                }
                this.captureCursor();
            }
        };

        this._onPointerLockChange = () => {
            if (this._isBrowserPointerLocked()) {
                this._pendingBrowserLock = false;
                this.isPaused = false;
                if (this.cursorMode !== 'locked') {
                    this.cursorMode = 'locked';
                    this._notifyCursorModeChange();
                }
                if (typeof this.onPauseToggle === 'function') this.onPauseToggle(false);
                this._syncCursorPresentation();
            } else if (!this._nativeCaptured) {
                // Browser pointer lock was released (e.g., user pressed Esc)
                if (this.cursorMode === 'locked') {
                    this.cursorMode = this.active ? 'ui' : 'system';
                    this._notifyCursorModeChange();
                }
                if (!this.isUIOpen && !this.isMobile() && !this.isPaused && !this.active) {
                    this.setPaused(true);
                }
                this._syncCursorPresentation();
            }
        };

        this._onPointerLockError = () => {
            // Keep pending flag so next user click can retry smoothly without throwing
            this._pendingBrowserLock = this.cursorMode === 'locked';
        };

        this._onWindowBlur = () => {
            this.keys = {};
            this.mouseButtons = {};
            this._lastClientX = null;
            this._lastClientY = null;
            this._expectWarp = null;
            if (this._nativeCaptured || this._isBrowserPointerLocked()) {
                this.releaseCursor({ showGameCursor: false });
            }
        };

        this._attachListeners();
        this._syncCursorPresentation();
    }

    _attachListeners() {
        if (typeof document === 'undefined') return;

        if (this.lockElement) {
            this._originalCursorStyle = this.lockElement.style?.cursor ?? '';
            this.lockElement.addEventListener('contextmenu', this._onContextMenu, false);
            this.lockElement.addEventListener('mouseenter', this._onMouseEnter);
            this.lockElement.addEventListener('mouseleave', this._onMouseLeave);
            this.lockElement.addEventListener('click', this._onClick);
        } else {
            document.addEventListener('contextmenu', this._onContextMenu, false);
            document.addEventListener('click', this._onClick);
        }

        document.addEventListener('keydown', this._onKeyDown);
        document.addEventListener('keyup', this._onKeyUp);
        document.addEventListener('mousedown', this._onMouseDown);
        document.addEventListener('mouseup', this._onMouseUp);
        document.addEventListener('wheel', this._onWheel, { passive: true });
        document.addEventListener('pointerlockchange', this._onPointerLockChange);
        document.addEventListener('pointerlockerror', this._onPointerLockError);
        document.addEventListener('mousemove', this._onWindowMouseMove);

        if (typeof window !== 'undefined') {
            window.addEventListener('blur', this._onWindowBlur);
        }
    }

    _shouldIgnoreClick(target) {
        if (!target || typeof target.closest !== 'function') return false;
        return this.ignoreLockSelectors.some((selector) => target.closest(selector) !== null);
    }

    _isBrowserPointerLocked() {
        if (typeof document === 'undefined') return false;
        return Boolean(
            document.pointerLockElement &&
            (document.pointerLockElement === this.lockElement || document.pointerLockElement === document.body)
        );
    }

    _getTargetRect() {
        if (this.lockElement && typeof this.lockElement.getBoundingClientRect === 'function') {
            const rect = this.lockElement.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) return rect;
        }
        const w = typeof window !== 'undefined' ? Math.max(window.innerWidth, 1) : 800;
        const h = typeof window !== 'undefined' ? Math.max(window.innerHeight, 1) : 450;
        return { left: 0, top: 0, right: w, bottom: h, width: w, height: h };
    }

    _updatePointerCoords(e) {
        if (typeof e?.clientX !== 'number' || typeof e?.clientY !== 'number') return;
        const rect = this._getTargetRect();
        const lx = e.clientX - rect.left;
        const ly = e.clientY - rect.top;
        const w = Math.max(rect.width, 1);
        const h = Math.max(rect.height, 1);

        this.cursorPos.x = Math.max(0, Math.min(w, lx));
        this.cursorPos.y = Math.max(0, Math.min(h, ly));
        this.mousePos.x = (this.cursorPos.x / w) * 2 - 1;
        this.mousePos.y = -(this.cursorPos.y / h) * 2 + 1;

        if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
            this.pointerInside = true;
        }
    }

    _handleNativeLockedMouseMove(e) {
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (this._expectWarp) {
            const dist = Math.hypot(e.clientX - this._expectWarp.x, e.clientY - this._expectWarp.y);
            if (dist <= 6) {
                this._lastClientX = e.clientX;
                this._lastClientY = e.clientY;
                this._expectWarp = null;
                this._warpInFlight = false;
                return;
            }
            if (now - this._expectWarp.at > 150) {
                this._expectWarp = null;
                this._warpInFlight = false;
            }
        }

        let dx = 0;
        let dy = 0;
        if (this._lastClientX !== null && this._lastClientY !== null) {
            dx = e.clientX - this._lastClientX;
            dy = e.clientY - this._lastClientY;
            // Guard against large OS warp jumps
            if (Math.abs(dx) > 350 || Math.abs(dy) > 350) {
                dx = e.movementX || 0;
                dy = e.movementY || 0;
            }
        } else {
            dx = e.movementX || 0;
            dy = e.movementY || 0;
        }

        this._lastClientX = e.clientX;
        this._lastClientY = e.clientY;
        this.mouseDelta.x += dx;
        this.mouseDelta.y += dy;

        // Keep hidden OS cursor inside a safe central box of the canvas via native warp
        const rect = this._getTargetRect();
        const marginX = Math.min(64, rect.width * 0.22);
        const marginY = Math.min(64, rect.height * 0.22);
        const nearEdge =
            e.clientX < rect.left + marginX ||
            e.clientX > rect.right - marginX ||
            e.clientY < rect.top + marginY ||
            e.clientY > rect.bottom - marginY;

        if (nearEdge && !this._warpInFlight && this.nativeCursorBridge?.warp) {
            this._warpNativeToCenter();
        }
    }

    _warpNativeToCenter() {
        if (!this.nativeCursorBridge?.warp) return;
        const rect = this._getTargetRect();
        const cx = Math.round(rect.left + rect.width * 0.5);
        const cy = Math.round(rect.top + rect.height * 0.5);
        this._expectWarp = {
            x: cx,
            y: cy,
            at: typeof performance !== 'undefined' ? performance.now() : Date.now()
        };
        this._warpInFlight = true;
        try {
            const res = this.nativeCursorBridge.warp(cx, cy);
            if (res && typeof res.catch === 'function') {
                res.catch(() => {
                    this._warpInFlight = false;
                    this._expectWarp = null;
                });
            }
        } catch {
            this._warpInFlight = false;
            this._expectWarp = null;
        }
    }

    _requestBrowserPointerLock() {
        if (!this.lockElement || typeof this.lockElement.requestPointerLock !== 'function') {
            return false;
        }
        try {
            let promise;
            try {
                promise = this.lockElement.requestPointerLock({ unadjustedMovement: true });
            } catch {
                promise = this.lockElement.requestPointerLock();
            }
            if (promise && typeof promise.catch === 'function') {
                promise.catch(() => {
                    // Fallback without unadjustedMovement if unsupported
                    try {
                        const fallback = this.lockElement?.requestPointerLock?.();
                        if (fallback && typeof fallback.catch === 'function') {
                            fallback.catch(() => {
                                this._pendingBrowserLock = this.cursorMode === 'locked';
                            });
                        }
                    } catch {
                        this._pendingBrowserLock = this.cursorMode === 'locked';
                    }
                });
            }
            return true;
        } catch {
            this._pendingBrowserLock = true;
            return false;
        }
    }

    _exitBrowserPointerLock() {
        if (typeof document === 'undefined') return;
        if (document.pointerLockElement && typeof document.exitPointerLock === 'function') {
            try {
                document.exitPointerLock();
            } catch {
                // Ignore browser exitPointerLock errors
            }
        }
    }

    _hasNativeBridge() {
        if (!this.nativeCursorBridge) return false;
        if (typeof this.nativeCursorBridge.isAvailable === 'function') {
            return Boolean(this.nativeCursorBridge.isAvailable());
        }
        return typeof this.nativeCursorBridge.capture === 'function';
    }

    _syncCursorPresentation() {
        const shouldHideSystem =
            this.autoHideSystemCursor &&
            this.active &&
            (this.cursorMode === 'locked' || this.cursorMode === 'ui');

        if (this.lockElement && this.lockElement.style) {
            this.lockElement.style.cursor = shouldHideSystem ? 'none' : (this._originalCursorStyle || '');
        }

        if (this.uiCanvas) {
            // Draw in-game software cursor ONLY when active in UI mode and pointer is over the canvas (or captured)
            const showGameCursor =
                this.active &&
                this.cursorMode === 'ui' &&
                (this.pointerInside || this._isBrowserPointerLocked() || this._nativeCaptured);
            this.uiCanvas.setCursorVisible(showGameCursor);
            if (showGameCursor) {
                this.uiCanvas.setCursorPosition(this.cursorPos.x, this.cursorPos.y);
            }
        }
    }

    _notifyCursorModeChange() {
        if (typeof this.onCursorModeChange === 'function') {
            this.onCursorModeChange(this.cursorMode, this.isPointerLocked());
        }
    }

    // --- Public Cursor & Lifecycle API ---

    attachUICanvas(uiCanvas) {
        this.uiCanvas = uiCanvas || null;
        this._syncCursorPresentation();
        return this;
    }

    setNativeCursorBridge(bridge) {
        this.nativeCursorBridge = bridge || null;
        return this;
    }

    setActive(active) {
        const next = Boolean(active);
        if (this.active === next) return;
        this.active = next;
        if (!next) {
            this.keys = {};
            this.mouseButtons = {};
            this.resetDeltas();
            this.releaseCursor({ showGameCursor: false });
        } else {
            if (this.cursorMode === 'system') {
                this.cursorMode = 'ui';
                this._notifyCursorModeChange();
            }
            this._syncCursorPresentation();
        }
    }

    /**
     * Set cursor mode explicitly:
     * - 'locked': capture & hide OS cursor, hide in-game pointer, feed mouseDelta
     * - 'ui': release OS grab/lock, hide OS cursor over game canvas, draw interactive in-game Canvas cursor
     * - 'system': release OS grab/lock, show normal OS cursor, hide in-game cursor
     * @param {CursorMode} mode
     */
    setCursorMode(mode) {
        if (mode === 'locked') {
            this.captureCursor();
        } else if (mode === 'ui') {
            this.releaseCursor({ showGameCursor: true });
        } else {
            this.releaseCursor({ showGameCursor: false });
        }
    }

    getCursorMode() {
        return this.cursorMode;
    }

    getCursorPosition() {
        return { x: this.cursorPos.x, y: this.cursorPos.y };
    }

    /**
     * Capture (lock) the cursor natively for 3D camera / FPS gameplay.
     * Uses NativeCursorBridge (Tauri OS grab + hide + safe-zone warp) when available,
     * falling back cleanly to browser Pointer Lock API.
     */
    captureCursor() {
        this.cursorMode = 'locked';
        this.isPaused = false;
        this.isUIOpen = false;
        this._pendingBrowserLock = false;
        this._lastClientX = null;
        this._lastClientY = null;
        this._expectWarp = null;
        this._warpInFlight = false;

        if (this.isMobile()) {
            if (typeof this.onPauseToggle === 'function') this.onPauseToggle(false);
            this._syncCursorPresentation();
            this._notifyCursorModeChange();
            return;
        }

        const rect = this._getTargetRect();
        const centerX = Math.round(rect.left + rect.width * 0.5);
        const centerY = Math.round(rect.top + rect.height * 0.5);

        if (this._hasNativeBridge()) {
            this._nativeCaptured = true;
            this._lastClientX = centerX;
            this._lastClientY = centerY;
            this._expectWarp = {
                x: centerX,
                y: centerY,
                at: typeof performance !== 'undefined' ? performance.now() : Date.now()
            };
            this._syncCursorPresentation();
            this._notifyCursorModeChange();

            try {
                const res = this.nativeCursorBridge.capture({
                    hideCursor: true,
                    centerX,
                    centerY
                });
                if (res && typeof res.then === 'function') {
                    res.then((ok) => {
                        if (ok === false && this.cursorMode === 'locked') {
                            this._nativeCaptured = false;
                            this._requestBrowserPointerLock();
                        }
                    }).catch(() => {
                        if (this.cursorMode === 'locked') {
                            this._nativeCaptured = false;
                            this._requestBrowserPointerLock();
                        }
                    });
                } else if (res === false) {
                    this._nativeCaptured = false;
                    this._requestBrowserLockOrDefer();
                }
            } catch {
                this._nativeCaptured = false;
                this._requestBrowserLockOrDefer();
            }
            return;
        }

        this._requestBrowserLockOrDefer();
        this._syncCursorPresentation();
        this._notifyCursorModeChange();
    }

    _requestBrowserLockOrDefer() {
        if (!this._requestBrowserPointerLock()) {
            this._pendingBrowserLock = true;
        }
    }

    /**
     * Release captured cursor natively.
     * By default, when the game is active, switches to 'ui' mode (OS cursor hidden over canvas,
     * in-game Canvas cursor rendered). Pass `{ showGameCursor: false }` to restore OS cursor completely.
     * @param {{ showGameCursor?: boolean }} [options]
     */
    releaseCursor(options = {}) {
        const showGameCursor = options.showGameCursor ?? this.active;
        const nextMode = showGameCursor && this.active ? 'ui' : 'system';
        const prevMode = this.cursorMode;

        this.cursorMode = nextMode;
        this._pendingBrowserLock = false;
        this._lastClientX = null;
        this._lastClientY = null;
        this._expectWarp = null;
        this._warpInFlight = false;

        if (this._isBrowserPointerLocked()) {
            this._exitBrowserPointerLock();
        }

        if (this._nativeCaptured || this._hasNativeBridge()) {
            const wasNative = this._nativeCaptured;
            this._nativeCaptured = false;
            if (wasNative || nextMode === 'system') {
                try {
                    const res = this.nativeCursorBridge?.release?.({ showCursor: true });
                    if (res && typeof res.catch === 'function') res.catch(() => {});
                } catch {
                    // Ignore native release errors
                }
            }
        }

        // Center virtual cursor if coming from locked mode so it appears right at screen center
        if (prevMode === 'locked') {
            const rect = this._getTargetRect();
            this.cursorPos.x = rect.width * 0.5;
            this.cursorPos.y = rect.height * 0.5;
            this.pointerInside = true;
        }

        this._syncCursorPresentation();
        if (prevMode !== nextMode) {
            this._notifyCursorModeChange();
        }
    }

    lock() {
        this.captureCursor();
    }

    unlock(options = {}) {
        this.releaseCursor(options);
    }

    setPaused(paused) {
        this.isPaused = Boolean(paused);
        if (typeof this.onPauseToggle === 'function') this.onPauseToggle(this.isPaused);
        if (this.isPaused && !this.isMobile()) {
            this.releaseCursor({ showGameCursor: this.active });
        }
    }

    // --- Virtual / Mobile Input ---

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

    onMouseMove(event) {
        if (this.isPaused || this.isUIOpen) return;
        this.mouseDelta.x += event.movementX || 0;
        this.mouseDelta.y += event.movementY || 0;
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
        if (this.isMobile()) return !this.isPaused && !this.isUIOpen && this.cursorMode === 'locked';
        if (this._nativeCaptured && this.cursorMode === 'locked') return true;
        return this._isBrowserPointerLocked();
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
        this.releaseCursor({ showGameCursor: false });

        if (typeof document === 'undefined') return;

        if (this.lockElement) {
            if (this.lockElement.style && this._originalCursorStyle !== null) {
                this.lockElement.style.cursor = this._originalCursorStyle;
            }
            this.lockElement.removeEventListener('contextmenu', this._onContextMenu, false);
            this.lockElement.removeEventListener('mouseenter', this._onMouseEnter);
            this.lockElement.removeEventListener('mouseleave', this._onMouseLeave);
            this.lockElement.removeEventListener('click', this._onClick);
        } else {
            document.removeEventListener('contextmenu', this._onContextMenu, false);
            document.removeEventListener('click', this._onClick);
        }

        document.removeEventListener('keydown', this._onKeyDown);
        document.removeEventListener('keyup', this._onKeyUp);
        document.removeEventListener('mousedown', this._onMouseDown);
        document.removeEventListener('mouseup', this._onMouseUp);
        document.removeEventListener('wheel', this._onWheel);
        document.removeEventListener('pointerlockchange', this._onPointerLockChange);
        document.removeEventListener('pointerlockerror', this._onPointerLockError);
        document.removeEventListener('mousemove', this._onWindowMouseMove);

        if (typeof window !== 'undefined') {
            window.removeEventListener('blur', this._onWindowBlur);
        }
    }
}

export default InputManager;
