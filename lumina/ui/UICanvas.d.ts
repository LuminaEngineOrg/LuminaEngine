import type * as THREE from 'three';
import type { Engine } from '../core/Engine.js';

export type UIAnchor =
    | 'top-left'
    | 'top-center'
    | 'top-right'
    | 'center-left'
    | 'center'
    | 'center-right'
    | 'bottom-left'
    | 'bottom-center'
    | 'bottom-right'
    | 'stretch';

export type UIWidgetKind =
    | 'panel'
    | 'text'
    | 'button'
    | 'progressbar'
    | 'slider'
    | 'speedometer'
    | 'minimap'
    | 'image'
    | 'crosshair'
    | 'vignette'
    | 'custom';

export type GameCursorVariant = 'default' | 'pointer' | 'crosshair' | 'grab' | 'custom';

export interface UIRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface UIWidget {
    id: string;
    kind: UIWidgetKind;
    name?: string;
    anchor?: UIAnchor;
    offsetX?: number;
    offsetY?: number;
    width?: number;
    height?: number;
    text?: string;
    bgColor?: string;
    textColor?: string;
    borderColor?: string;
    borderWidth?: number;
    borderRadius?: number;
    fontSize?: number | null;
    fontWeight?: string;
    fontFamily?: string | null;
    textAlign?: CanvasTextAlign;
    opacity?: number;
    zIndex?: number;
    value?: number;
    min?: number;
    max?: number;
    eventBinding?: string;
    visible?: boolean;
    interactive?: boolean;
    disabled?: boolean;
    image?: CanvasImageSource | null;
    draw?: ((ctx: CanvasRenderingContext2D, rect: UIRect, state: { isHovered: boolean; isActive: boolean; isSelected: boolean }) => void) | null;
    onClick?: ((widget: UIWidget) => void) | null;
    onChange?: ((value: number, widget: UIWidget) => void) | null;
    children?: UIWidget[];
}

export interface UIHudState {
    active?: boolean;
    hp?: number;
    maxHp?: number;
    ammo?: number;
    magSize?: number;
    reloading?: boolean;
    weaponName?: string;
    wave?: number;
    kills?: number;
    score?: number;
    showCrosshair?: boolean;
    hitmarker?: 'none' | 'body' | 'head';
    damageFlash?: number;
    toast?: string;
    gameOver?: boolean;
    hint?: string;
}

export interface GameCursorStyle {
    variant?: GameCursorVariant | null;
    size?: number;
    color?: string;
    accentColor?: string;
    outlineColor?: string;
    customDraw?: ((ctx: CanvasRenderingContext2D, style: GameCursorStyle) => void) | null;
}

export interface UICanvasOptions {
    width?: number;
    height?: number;
    pixelRatio?: number;
    enabled?: boolean;
    enableWebGLComposite?: boolean;
    onHudAction?: ((action: string) => void) | null;
}

export declare function computeWidgetRect(
    widget: Partial<UIWidget>,
    parentWidth: number,
    parentHeight: number,
    parentX?: number,
    parentY?: number
): UIRect;

export declare function drawGameCursor(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    style?: GameCursorStyle
): void;

export class UICanvas {
    engine: Engine | null;
    enabled: boolean;
    showWidgets: boolean;
    width: number;
    height: number;
    pixelRatio: number;
    widgets: UIWidget[];
    hudState: UIHudState | null;
    customDrawers: Array<(ctx: CanvasRenderingContext2D, width: number, height: number, ui: UICanvas) => void>;
    hoveredWidgetId: string | null;
    activeWidgetId: string | null;
    draggingSliderId: string | null;
    selectedWidgetId: string | null;
    cursor: {
        visible: boolean;
        x: number;
        y: number;
        variant: GameCursorVariant;
        overrideVariant: GameCursorVariant | null;
        size: number;
        color: string;
        accentColor: string;
        outlineColor: string;
        customDraw: ((ctx: CanvasRenderingContext2D, style: GameCursorStyle) => void) | null;
    };

    constructor(engine?: Engine | null, options?: UICanvasOptions);

    markDirty(): void;
    setSize(width: number, height: number, pixelRatio?: number | null): void;
    loadDocument(doc: { showInGameView?: boolean; widgets?: UIWidget[] } | null): this;
    setWidgets(widgets: UIWidget[]): this;
    addWidget(widget: Partial<UIWidget>): UIWidget;
    updateWidget(id: string, patch: Partial<UIWidget>): UIWidget | null;
    removeWidget(id: string): boolean;
    getWidget(id: string, list?: UIWidget[]): UIWidget | null;
    clearWidgets(): void;
    setHudState(patch: Partial<UIHudState> | null): void;
    clearHudState(): void;
    addCustomDrawer(fn: (ctx: CanvasRenderingContext2D, width: number, height: number, ui: UICanvas) => void): () => void;
    setCursorVisible(visible: boolean): void;
    setCursorPosition(x: number, y: number): void;
    setCursorStyle(style?: GameCursorStyle): void;
    hitTest(x: number, y: number, interactiveOnly?: boolean): {
        id: string;
        widget?: UIWidget;
        rect: UIRect;
        hudAction?: string;
    } | null;
    handlePointerMove(x: number, y: number): { consumed: boolean; hoveredId: string | null };
    handlePointerDown(x: number, y: number, button?: number): { consumed: boolean; widgetId: string | null };
    handlePointerUp(x: number, y: number, button?: number): { consumed: boolean; clickedId: string | null; signal: string | null };
    renderToContext(
        ctx: CanvasRenderingContext2D,
        width?: number,
        height?: number,
        options?: { includeCursor?: boolean; clear?: boolean }
    ): void;
    hasVisibleContent(): boolean;
    renderWebGL(webglRenderer: THREE.WebGLRenderer): void;
    dispose(): void;
}

export default UICanvas;
