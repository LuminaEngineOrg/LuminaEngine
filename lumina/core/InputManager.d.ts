import type * as THREE from 'three';

export interface InputManagerOptions {
    enablePointerLock?: boolean;
    preventContextMenu?: boolean;
    ignoreLockSelectors?: string[];
    onPauseToggle?: ((paused: boolean) => void) | null;
}

export class InputManager {
    keys: Record<string, boolean>;
    lastKeys: Record<string, boolean>;
    mouseButtons: Record<number, boolean>;
    lastMouseButtons: Record<number, boolean>;
    mouseDelta: { x: number; y: number };
    scrollDelta: number;
    lockElement: HTMLElement | null;
    mousePos: THREE.Vector2;
    enablePointerLock: boolean;
    preventContextMenu: boolean;
    ignoreLockSelectors: string[];
    joystickInput: { x: number; y: number };
    touchDelta: { x: number; y: number };
    isSprintingMobile: boolean;
    isPaused: boolean;
    isUIOpen: boolean;
    onPauseToggle: ((paused: boolean) => void) | null;

    constructor(targetElement: HTMLElement | null, options?: InputManagerOptions);

    setJoystickInput(x: number, y: number): void;
    addTouchDelta(dx: number, dy: number): void;
    emulateKey(code: string, pressed: boolean): void;
    setMobileSprint(isActive: boolean): void;
    emulateMouseClick(button: number): void;
    emulateMouseHold(button: number, isDown: boolean): void;
    isMobile(): boolean;
    lock(): void;
    setPaused(paused: boolean): void;
    onMouseMove(event: MouseEvent): void;
    isKeyDown(key: string): boolean;
    wasKeyJustPressed(key: string): boolean;
    isMouseButtonDown(button: number): boolean;
    wasMouseButtonJustPressed(button: number): boolean;
    getMouseDelta(): { x: number; y: number };
    getScrollDelta(): number;
    isPointerLocked(): boolean;
    resetDeltas(): void;
    lateUpdate(): void;
    dispose(): void;
}

export default InputManager;

