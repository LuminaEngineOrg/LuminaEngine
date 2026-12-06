// lumina/core/TouchControls.js
// author: Nazaryan A.K.
// github: @Sl1dee36

export class TouchControls {
    /**
     * Generic virtual touch controller for mobile/tablet devices.
     * @param {import('./InputManager.js').InputManager} inputManager
     * @param {Object} [options]
     * @param {string|HTMLElement} [options.joystickZone] - Element or CSS selector for the virtual joystick zone
     * @param {string|HTMLElement} [options.joystickKnob] - Element or CSS selector for the joystick knob
     * @param {number} [options.maxRadius=70] - Maximum joystick displacement in pixels
     * @param {number} [options.lookSensitivity=2.0] - Camera drag multiplier
     * @param {number} [options.holdThreshold=250] - Milliseconds to classify touch as hold
     * @param {number} [options.dragThreshold=15] - Pixel distance to classify touch as drag
     * @param {string[]} [options.ignoreSelectors=['[data-lumina-ui]']] - Selectors excluded from look/tap tracking
     * @param {Array<{selector: string, key: string}>} [options.buttons=[]] - Virtual buttons mapped to keyboard codes
     * @param {() => void} [options.onTap] - Callback fired on quick tap (defaults to right-click emulation)
     * @param {(active: boolean) => void} [options.onHoldChange] - Callback fired on hold start/end (defaults to left-click hold)
     * @param {boolean} [options.forceEnable=false] - Enable even on non-mobile user agents
     */
    constructor(inputManager, options = {}) {
        this.inputManager = inputManager;
        this.options = options;

        this.joystickZone = this._resolveElement(options.joystickZone);
        this.joystickKnob = this._resolveElement(options.joystickKnob);
        this.maxRadius = options.maxRadius ?? 70;
        this.lookSensitivity = options.lookSensitivity ?? 2.0;
        this.holdThreshold = options.holdThreshold ?? 250;
        this.dragThreshold = options.dragThreshold ?? 15;
        this.ignoreSelectors = options.ignoreSelectors ?? ['[data-lumina-ui]'];

        this.onTap = options.onTap ?? (() => this.inputManager.emulateMouseClick(2));
        this.onHoldChange = options.onHoldChange ?? ((active) => this.inputManager.emulateMouseHold(0, active));

        // Joystick state
        this.touchId = null;
        this.origin = { x: 0, y: 0 };

        // Look / gesture state
        this.lookTouchId = null;
        this.lastLookX = 0;
        this.lastLookY = 0;
        this.tapStartX = 0;
        this.tapStartY = 0;
        this.interactionTimer = null;
        this.isHolding = false;
        this.isDrag = false;

        this._cleanups = [];

        if (options.forceEnable || this.isMobile()) {
            this.init();
        }
    }

    _resolveElement(target) {
        if (!target || typeof document === 'undefined') return null;
        return typeof target === 'string' ? document.querySelector(target) : target;
    }

    _listen(target, event, handler, options) {
        if (!target) return;
        target.addEventListener(event, handler, options);
        this._cleanups.push(() => target.removeEventListener(event, handler, options));
    }

    isMobile() {
        return this.inputManager.isMobile();
    }

    init() {
        if (typeof document === 'undefined') return;

        // Virtual joystick
        if (this.joystickZone) {
            this._listen(this.joystickZone, 'touchstart', (e) => {
                e.preventDefault();
                const touch = e.changedTouches[0];
                this.touchId = touch.identifier;
                this.origin = { x: touch.clientX, y: touch.clientY };
                this.updateJoystick(touch.clientX, touch.clientY);
            }, { passive: false });

            this._listen(this.joystickZone, 'touchmove', (e) => {
                e.preventDefault();
                for (let i = 0; i < e.changedTouches.length; i++) {
                    if (e.changedTouches[i].identifier === this.touchId) {
                        this.updateJoystick(e.changedTouches[i].clientX, e.changedTouches[i].clientY);
                        break;
                    }
                }
            }, { passive: false });

            const endJoystick = (e) => {
                for (let i = 0; i < e.changedTouches.length; i++) {
                    if (e.changedTouches[i].identifier === this.touchId) {
                        this.touchId = null;
                        this.resetJoystick();
                        break;
                    }
                }
            };
            this._listen(this.joystickZone, 'touchend', endJoystick);
            this._listen(this.joystickZone, 'touchcancel', endJoystick);
        }

        // Look + tap/hold gesture tracking
        this._listen(document, 'touchstart', (e) => {
            if (this._shouldIgnoreTouch(e.target)) return;

            if (this.lookTouchId === null) {
                const touch = e.changedTouches[0];
                this.lookTouchId = touch.identifier;
                this.lastLookX = touch.clientX;
                this.lastLookY = touch.clientY;
                this.tapStartX = touch.clientX;
                this.tapStartY = touch.clientY;
                this.isDrag = false;
                this.isHolding = false;

                this.interactionTimer = setTimeout(() => {
                    if (!this.isDrag) {
                        this.isHolding = true;
                        this.onHoldChange(true);
                        if (navigator.vibrate) navigator.vibrate(25);
                    }
                }, this.holdThreshold);
            }
        }, { passive: false });

        this._listen(document, 'touchmove', (e) => {
            for (let i = 0; i < e.changedTouches.length; i++) {
                if (e.changedTouches[i].identifier === this.lookTouchId) {
                    const touch = e.changedTouches[i];
                    const dx = touch.clientX - this.lastLookX;
                    const dy = touch.clientY - this.lastLookY;

                    this.inputManager.addTouchDelta(dx * this.lookSensitivity, dy * this.lookSensitivity);

                    this.lastLookX = touch.clientX;
                    this.lastLookY = touch.clientY;

                    const dist = Math.hypot(touch.clientX - this.tapStartX, touch.clientY - this.tapStartY);
                    if (dist > this.dragThreshold) {
                        this.isDrag = true;
                        if (this.interactionTimer) clearTimeout(this.interactionTimer);

                        if (this.isHolding) {
                            this.isHolding = false;
                            this.onHoldChange(false);
                        }
                    }
                }
            }
        }, { passive: false });

        const endLook = (e) => {
            for (let i = 0; i < e.changedTouches.length; i++) {
                if (e.changedTouches[i].identifier === this.lookTouchId) {
                    this.lookTouchId = null;
                    if (this.interactionTimer) clearTimeout(this.interactionTimer);

                    if (this.isHolding) {
                        this.isHolding = false;
                        this.onHoldChange(false);
                    } else if (!this.isDrag) {
                        this.onTap();
                    }
                }
            }
        };
        this._listen(document, 'touchend', endLook);
        this._listen(document, 'touchcancel', endLook);

        // Declarative virtual buttons
        for (const binding of this.options.buttons ?? []) {
            this.bindButton(binding.selector, binding.key);
        }
    }

    _shouldIgnoreTouch(target) {
        if (!target) return false;
        if (this.joystickZone && this.joystickZone.contains(target)) return true;
        if (typeof target.closest !== 'function') return false;
        return this.ignoreSelectors.some((selector) => target.closest(selector) !== null);
    }

    bindButton(selectorOrElement, keyCode) {
        const btn = this._resolveElement(selectorOrElement);
        if (!btn) return;

        this._listen(btn, 'touchstart', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.inputManager.emulateKey(keyCode, true);
            btn.classList.add('active');
        }, { passive: false });

        const release = (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.inputManager.emulateKey(keyCode, false);
            btn.classList.remove('active');
        };
        this._listen(btn, 'touchend', release, { passive: false });
        this._listen(btn, 'touchcancel', release, { passive: false });
    }

    updateJoystick(x, y) {
        let dx = x - this.origin.x;
        let dy = y - this.origin.y;
        const dist = Math.hypot(dx, dy);

        if (dist > this.maxRadius) {
            dx = (dx / dist) * this.maxRadius;
            dy = (dy / dist) * this.maxRadius;
        }

        if (this.joystickKnob) {
            this.joystickKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        }
        this.inputManager.setJoystickInput(dx / this.maxRadius, dy / this.maxRadius);
    }

    resetJoystick() {
        if (this.joystickKnob) {
            this.joystickKnob.style.transform = 'translate(-50%, -50%)';
        }
        this.inputManager.setJoystickInput(0, 0);
    }

    dispose() {
        if (this.interactionTimer) {
            clearTimeout(this.interactionTimer);
            this.interactionTimer = null;
        }
        for (const cleanup of this._cleanups) {
            cleanup();
        }
        this._cleanups.length = 0;
    }
}

export default TouchControls;
