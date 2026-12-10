import type * as THREE from 'three';
import type { UICanvas } from '../ui/UICanvas.js';

export type CursorMode = 'locked' | 'ui' | 'system';

export interface NativeCursorBridge {
    isAvailable?: () => boolean;
    capture: (opts: { hideCursor: boolean; centerX: number; centerY: number }) => Promise<boolean> | boolean;
    release: (opts: { showCursor: boolean }) => Promise<void> | void;
    warp?: (x: number, y: number) => Promise<void> | void;
    setVisible?: (visible: boolean) => Promise<void> | void;
}

export interface InputManagerOptions {
    enablePointerLock?: boolean;
    autoHideSystemCursor?: boolean;
    preventContextMenu?: boolean;
    ignoreLockSelectors?: string[];
    active?: boolean;
    initialCursorMode?: CursorMode;
    nativeCursorBridge?: NativeCursorBridge | null;
    uiCanvas?: UICanvas | null;
    onPauseToggle?: ((paused: boolean) => void) | null;
    onCursorModeChange?: ((mode: CursorMode, locked: boolean) => void) | null;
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
    cursorPos: { x: number; y: number };
    pointerInside: boolean;
    enablePointerLock: boolean;
    autoHideSystemCursor: boolean;
    preventContextMenu: boolean;
    ignoreLockSelectors: string[];
    active: boolean;
    cursorMode: CursorMode;
    nativeCursorBridge: NativeCursorBridge | null;
    uiCanvas: UICanvas | null;
    joystickInput: { x: number; y: number };
    touchDelta: { x: number; y: number };
    isSprintingMobile: boolean;
    isPaused: boolean;
    isUIOpen: boolean;
    onPauseToggle: ((paused: boolean) => void) | null;
    onCursorModeChange: ((mode: CursorMode, locked: boolean) => void) | null;

    constructor(targetElement: HTMLElement | null, options?: InputManagerOptions);

    attachUICanvas(uiCanvas: UICanvas | null): this;
    setNativeCursorBridge(bridge: NativeCursorBridge | null): this;
    setActive(active: boolean): void;
    setCursorMode(mode: CursorMode): void;
    getCursorMode(): CursorMode;
    getCursorPosition(): { x: number; y: number };
    captureCursor(): void;
    releaseCursor(options?: { showGameCursor?: boolean }): void;
    lock(): void;
    unlock(options?: { showGameCursor?: boolean }): void;
    setJoystickInput(x: number, y: number): void;
    addTouchDelta(dx: number, dy: number): void;
    emulateKey(code: string, pressed: boolean): void;
    setMobileSprint(isActive: boolean): void;
    emulateMouseClick(button: number): void;
    emulateMouseHold(button: number, isDown: boolean): void;
    isMobile(): boolean;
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
