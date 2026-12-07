import type { InputManager } from './InputManager.js';

export interface TouchButtonBinding {
    selector: string | HTMLElement;
    key: string;
}

export interface TouchControlsOptions {
    joystickZone?: string | HTMLElement;
    joystickKnob?: string | HTMLElement;
    maxRadius?: number;
    lookSensitivity?: number;
    holdThreshold?: number;
    dragThreshold?: number;
    ignoreSelectors?: string[];
    buttons?: TouchButtonBinding[];
    onTap?: () => void;
    onHoldChange?: (active: boolean) => void;
    forceEnable?: boolean;
}

export class TouchControls {
    inputManager: InputManager;
    options: TouchControlsOptions;
    joystickZone: HTMLElement | null;
    joystickKnob: HTMLElement | null;
    maxRadius: number;
    lookSensitivity: number;
    holdThreshold: number;
    dragThreshold: number;
    ignoreSelectors: string[];
    onTap: () => void;
    onHoldChange: (active: boolean) => void;

    constructor(inputManager: InputManager, options?: TouchControlsOptions);

    isMobile(): boolean;
    init(): void;
    bindButton(selectorOrElement: string | HTMLElement, keyCode: string): void;
    updateJoystick(x: number, y: number): void;
    resetJoystick(): void;
    dispose(): void;
}

export default TouchControls;

