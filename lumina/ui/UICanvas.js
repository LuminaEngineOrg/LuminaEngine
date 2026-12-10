// lumina/ui/UICanvas.js
// Full-fledged Canvas 2D + WebGL-composited UI & Software Cursor subsystem for LuminaEngine
// Renders all game UI (widgets, HUD, crosshair, overlays, and in-game cursor) on <canvas> without HTML DOM nodes.
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';

const DEFAULT_FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MONO_FONT_FAMILY = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

/**
 * Resolve anchored rectangle coordinates in logical canvas pixels.
 * @param {Object} widget
 * @param {number} parentWidth
 * @param {number} parentHeight
 * @param {number} [parentX=0]
 * @param {number} [parentY=0]
 * @returns {{ x: number, y: number, width: number, height: number }}
 */
export function computeWidgetRect(widget, parentWidth, parentHeight, parentX = 0, parentY = 0) {
    const ox = Number(widget.offsetX) || 0;
    const oy = Number(widget.offsetY) || 0;
    const w = Math.max(0, Number(widget.width) || 0);
    const h = Math.max(0, Number(widget.height) || 0);
    const anchor = widget.anchor || 'top-left';

    switch (anchor) {
        case 'stretch':
            return {
                x: parentX + ox,
                y: parentY + oy,
                width: Math.max(0, parentWidth - ox * 2),
                height: Math.max(0, parentHeight - oy * 2)
            };
        case 'top-left':
            return { x: parentX + ox, y: parentY + oy, width: w, height: h };
        case 'top-center':
            return { x: parentX + (parentWidth - w) * 0.5 + ox, y: parentY + oy, width: w, height: h };
        case 'top-right':
            return { x: parentX + parentWidth - w - ox, y: parentY + oy, width: w, height: h };
        case 'center-left':
            return { x: parentX + ox, y: parentY + (parentHeight - h) * 0.5 + oy, width: w, height: h };
        case 'center-right':
            return { x: parentX + parentWidth - w - ox, y: parentY + (parentHeight - h) * 0.5 + oy, width: w, height: h };
        case 'bottom-left':
            return { x: parentX + ox, y: parentY + parentHeight - h - oy, width: w, height: h };
        case 'bottom-center':
            return { x: parentX + (parentWidth - w) * 0.5 + ox, y: parentY + parentHeight - h - oy, width: w, height: h };
        case 'bottom-right':
            return { x: parentX + parentWidth - w - ox, y: parentY + parentHeight - h - oy, width: w, height: h };
        case 'center':
        default:
            return {
                x: parentX + (parentWidth - w) * 0.5 + ox,
                y: parentY + (parentHeight - h) * 0.5 + oy,
                width: w,
                height: h
            };
    }
}

function drawRoundedRectPath(ctx, x, y, w, h, radius) {
    const r = Math.max(0, Math.min(radius, w * 0.5, h * 0.5));
    ctx.beginPath();
    if (r <= 0) {
        ctx.rect(x, y, w, h);
    } else if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, w, h, r);
    } else {
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }
}

function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
}

function createCanvasElement(width, height) {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(width));
    canvas.height = Math.max(1, Math.floor(height));
    return canvas;
}

/**
 * Draw a crisp vector in-game cursor onto a 2D context at (x, y).
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {Object} [style]
 */
export function drawGameCursor(ctx, x, y, style = {}) {
    const variant = style.variant || 'default';
    const size = style.size ?? 20;
    const color = style.color || '#f8fafc';
    const accent = style.accentColor || '#38bdf8';
    const outline = style.outlineColor || '#090d16';

    ctx.save();
    ctx.translate(x, y);

    if (typeof style.customDraw === 'function') {
        style.customDraw(ctx, style);
        ctx.restore();
        return;
    }

    if (variant === 'crosshair') {
        const arm = size * 0.42;
        const gap = size * 0.16;
        ctx.lineCap = 'round';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-arm - gap, 0); ctx.lineTo(-gap, 0);
        ctx.moveTo(gap, 0); ctx.lineTo(arm + gap, 0);
        ctx.moveTo(0, -arm - gap); ctx.lineTo(0, -gap);
        ctx.moveTo(0, gap); ctx.lineTo(0, arm + gap);
        ctx.stroke();

        ctx.strokeStyle = color;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(0, 0, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
    }

    const s = size / 20;
    ctx.scale(s, s);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (variant === 'pointer' || variant === 'grab') {
        // Subtle glow ring under tip for interactive targets
        ctx.save();
        ctx.beginPath();
        ctx.arc(2, 2, variant === 'grab' ? 7.5 : 6, 0, Math.PI * 2);
        ctx.fillStyle = variant === 'grab' ? 'rgba(250, 204, 21, 0.28)' : 'rgba(56, 189, 248, 0.25)';
        ctx.fill();
        ctx.restore();
    }

    // Crisp angular game pointer arrow
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 17.5);
    ctx.lineTo(4.6, 13.4);
    ctx.lineTo(8.1, 20);
    ctx.lineTo(10.8, 18.7);
    ctx.lineTo(7.4, 12.1);
    ctx.lineTo(13.4, 12.1);
    ctx.closePath();

    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetX = 1;
    ctx.shadowOffsetY = 1.5;

    ctx.fillStyle = variant === 'pointer' ? accent : variant === 'grab' ? '#facc15' : color;
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.7;
    ctx.stroke();

    // Inner bevel accent
    ctx.beginPath();
    ctx.moveTo(2.1, 3.6);
    ctx.lineTo(2.1, 13.2);
    ctx.lineTo(5.1, 10.6);
    ctx.lineTo(9.4, 10.6);
    ctx.closePath();
    ctx.fillStyle = variant === 'default' ? 'rgba(56, 189, 248, 0.35)' : 'rgba(255, 255, 255, 0.35)';
    ctx.fill();

    ctx.restore();
}

export class UICanvas {
    /**
     * @param {import('../core/Engine.js').Engine | null} [engine=null]
     * @param {Object} [options]
     * @param {number} [options.width=800]
     * @param {number} [options.height=450]
     * @param {number} [options.pixelRatio=1]
     * @param {boolean} [options.enabled=true]
     * @param {boolean} [options.enableWebGLComposite=true]
     */
    constructor(engine = null, options = {}) {
        this.engine = engine;
        this.enabled = options.enabled ?? true;
        this.showWidgets = true;
        this.width = Math.max(1, Math.floor(options.width ?? engine?.renderer?.width ?? 800));
        this.height = Math.max(1, Math.floor(options.height ?? engine?.renderer?.height ?? 450));
        const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
        this.pixelRatio = options.pixelRatio ?? dpr;

        /** @type {Array<Object>} */
        this.widgets = [];
        /** @type {Object|null} */
        this.hudState = null;
        /** @type {Array<Function>} */
        this.customDrawers = [];

        // Interactive widget state
        this.hoveredWidgetId = null;
        this.activeWidgetId = null;
        this.draggingSliderId = null;
        this.selectedWidgetId = null; // Optional highlight (e.g., UI Designer)
        this._hudInteractiveRects = [];

        // Software in-game cursor state
        this.cursor = {
            visible: false,
            x: this.width * 0.5,
            y: this.height * 0.5,
            variant: 'default', // 'default' | 'pointer' | 'crosshair' | 'grab' | 'custom'
            overrideVariant: null,
            size: 20,
            color: '#f8fafc',
            accentColor: '#38bdf8',
            outlineColor: '#090d16',
            customDraw: null
        };

        this._dirty = true;
        this._cursorTexDirty = true;
        this._lastCursorKey = '';

        // Offscreen 2D canvases + WebGL composite resources (lazy-initialized when DOM/WebGL exists)
        this._uiCanvas = null;
        this._uiCtx = null;
        this._uiTexture = null;
        this._cursorCanvas = null;
        this._cursorCtx = null;
        this._cursorTexture = null;

        this._overlayScene = null;
        this._overlayCamera = null;
        this._uiQuad = null;
        this._cursorQuad = null;
        this._enableWebGLComposite = options.enableWebGLComposite ?? true;

        this._onHudAction = options.onHudAction ?? null;
    }

    markDirty() {
        this._dirty = true;
    }

    setSize(width, height, pixelRatio = null) {
        const w = Math.max(1, Math.floor(width));
        const h = Math.max(1, Math.floor(height));
        const pr = pixelRatio ?? this.pixelRatio;
        if (this.width === w && this.height === h && this.pixelRatio === pr) return;

        this.width = w;
        this.height = h;
        this.pixelRatio = pr;
        this.cursor.x = clamp(this.cursor.x, 0, w);
        this.cursor.y = clamp(this.cursor.y, 0, h);

        if (this._uiCanvas) {
            this._uiCanvas.width = Math.max(1, Math.floor(w * pr));
            this._uiCanvas.height = Math.max(1, Math.floor(h * pr));
        }
        if (this._uiTexture) {
            this._uiTexture.dispose();
            this._uiTexture = null;
            if (this._uiQuad) {
                this._uiTexture = this._createTexture(this._uiCanvas);
                this._uiQuad.material.map = this._uiTexture;
                this._uiQuad.material.needsUpdate = true;
            }
        }
        this._updateCursorQuadTransform();
        this._dirty = true;
    }

    // --- Widget management ---

    /**
     * Load a Lunity `.luui.json` document into this canvas.
     * @param {{ showInGameView?: boolean, widgets?: Array<Object> } | null} doc
     */
    loadDocument(doc) {
        if (!doc) {
            this.widgets = [];
            this.showWidgets = false;
            this._dirty = true;
            return this;
        }
        this.showWidgets = doc.showInGameView !== false;
        this.widgets = Array.isArray(doc.widgets)
            ? doc.widgets.map((w) => ({ ...w }))
            : [];
        this._dirty = true;
        return this;
    }

    setWidgets(widgets) {
        this.widgets = Array.isArray(widgets) ? widgets.map((w) => ({ ...w })) : [];
        this._dirty = true;
        return this;
    }

    addWidget(widget) {
        const node = {
            id: widget.id || `ui-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            kind: widget.kind || 'panel',
            name: widget.name || widget.kind || 'Widget',
            anchor: widget.anchor || 'top-left',
            offsetX: widget.offsetX ?? 0,
            offsetY: widget.offsetY ?? 0,
            width: widget.width ?? 120,
            height: widget.height ?? 32,
            text: widget.text ?? '',
            bgColor: widget.bgColor ?? 'rgba(15, 23, 42, 0.82)',
            textColor: widget.textColor ?? '#f8fafc',
            borderColor: widget.borderColor ?? 'rgba(255, 255, 255, 0.2)',
            borderWidth: widget.borderWidth ?? 1,
            borderRadius: widget.borderRadius ?? 6,
            fontSize: widget.fontSize ?? null,
            fontWeight: widget.fontWeight ?? '700',
            fontFamily: widget.fontFamily ?? null,
            textAlign: widget.textAlign ?? 'center',
            opacity: widget.opacity ?? 1,
            zIndex: widget.zIndex ?? 0,
            value: widget.value ?? 0,
            min: widget.min ?? 0,
            max: widget.max ?? 100,
            eventBinding: widget.eventBinding ?? '',
            visible: widget.visible !== false,
            interactive: widget.interactive,
            disabled: Boolean(widget.disabled),
            image: widget.image ?? null,
            draw: widget.draw ?? null,
            onClick: widget.onClick ?? null,
            onChange: widget.onChange ?? null,
            children: Array.isArray(widget.children) ? widget.children : undefined
        };
        this.widgets.push(node);
        this._dirty = true;
        return node;
    }

    updateWidget(id, patch) {
        const target = this.getWidget(id);
        if (!target) return null;
        Object.assign(target, patch);
        this._dirty = true;
        return target;
    }

    removeWidget(id) {
        const idx = this.widgets.findIndex((w) => w.id === id);
        if (idx === -1) return false;
        this.widgets.splice(idx, 1);
        if (this.hoveredWidgetId === id) this.hoveredWidgetId = null;
        if (this.activeWidgetId === id) this.activeWidgetId = null;
        if (this.draggingSliderId === id) this.draggingSliderId = null;
        this._dirty = true;
        return true;
    }

    getWidget(id, list = this.widgets) {
        for (const w of list) {
            if (w.id === id) return w;
            if (Array.isArray(w.children)) {
                const nested = this.getWidget(id, w.children);
                if (nested) return nested;
            }
        }
        return null;
    }

    clearWidgets() {
        this.widgets = [];
        this.hoveredWidgetId = null;
        this.activeWidgetId = null;
        this.draggingSliderId = null;
        this._dirty = true;
    }

    // --- Built-in Runtime Gameplay HUD layer (100% Canvas, replaces HTML HUD overlays) ---

    setHudState(patch) {
        if (!patch) {
            if (this.hudState !== null) {
                this.hudState = null;
                this._hudInteractiveRects = [];
                this._dirty = true;
            }
            return;
        }
        const next = { ...(this.hudState || {}), ...patch };
        // Shallow diff to avoid unnecessary redraws when values didn't change
        let changed = !this.hudState;
        if (!changed) {
            for (const key of Object.keys(next)) {
                if (this.hudState[key] !== next[key]) {
                    changed = true;
                    break;
                }
            }
        }
        if (changed) {
            this.hudState = next;
            this._dirty = true;
        }
    }

    clearHudState() {
        this.setHudState(null);
    }

    addCustomDrawer(fn) {
        if (typeof fn !== 'function') return () => {};
        this.customDrawers.push(fn);
        this._dirty = true;
        return () => {
            const idx = this.customDrawers.indexOf(fn);
            if (idx !== -1) {
                this.customDrawers.splice(idx, 1);
                this._dirty = true;
            }
        };
    }

    // --- Software Cursor API ---

    setCursorVisible(visible) {
        const next = Boolean(visible);
        if (this.cursor.visible !== next) {
            this.cursor.visible = next;
            if (this._cursorQuad) {
                this._cursorQuad.visible = next;
            }
        }
    }

    setCursorPosition(x, y) {
        const nx = clamp(Number(x) || 0, 0, this.width);
        const ny = clamp(Number(y) || 0, 0, this.height);
        this.cursor.x = nx;
        this.cursor.y = ny;
        this._updateCursorQuadTransform();
    }

    setCursorStyle(style = {}) {
        if (style.variant !== undefined) this.cursor.overrideVariant = style.variant;
        if (style.size !== undefined) this.cursor.size = style.size;
        if (style.color !== undefined) this.cursor.color = style.color;
        if (style.accentColor !== undefined) this.cursor.accentColor = style.accentColor;
        if (style.outlineColor !== undefined) this.cursor.outlineColor = style.outlineColor;
        if (style.customDraw !== undefined) this.cursor.customDraw = style.customDraw;
        this._cursorTexDirty = true;
    }

    _resolveCursorVariant() {
        if (this.cursor.overrideVariant) return this.cursor.overrideVariant;
        if (this.draggingSliderId) return 'grab';
        if (this.hoveredWidgetId) return 'pointer';
        return this.cursor.variant || 'default';
    }

    // --- Layout & Hit-testing ---

    _collectLayoutEntries(list, parentX, parentY, parentW, parentH, out) {
        const sorted = [...list].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
        for (const w of sorted) {
            if (w.visible === false) continue;
            const rect = computeWidgetRect(w, parentW, parentH, parentX, parentY);
            out.push({ widget: w, rect });
            if (Array.isArray(w.children) && w.children.length > 0) {
                this._collectLayoutEntries(w.children, rect.x, rect.y, rect.width, rect.height, out);
            }
        }
    }

    _isWidgetInteractive(w) {
        if (w.disabled) return false;
        if (typeof w.interactive === 'boolean') return w.interactive;
        return w.kind === 'button' || w.kind === 'slider' || typeof w.onClick === 'function';
    }

    /**
     * Find topmost widget under logical coordinates (x, y).
     * @param {number} x
     * @param {number} y
     * @param {boolean} [interactiveOnly=true]
     * @returns {{ id: string, widget?: Object, rect: {x:number,y:number,width:number,height:number}, hudAction?: string } | null}
     */
    hitTest(x, y, interactiveOnly = true) {
        // 1. Check built-in HUD interactive elements (topmost layer, e.g., Game Over Restart button)
        for (let i = this._hudInteractiveRects.length - 1; i >= 0; i--) {
            const item = this._hudInteractiveRects[i];
            if (
                x >= item.rect.x &&
                x <= item.rect.x + item.rect.width &&
                y >= item.rect.y &&
                y <= item.rect.y + item.rect.height
            ) {
                return item;
            }
        }

        // 2. Check .luui / user widgets from top-most to bottom-most
        if (!this.showWidgets || this.widgets.length === 0) return null;
        const entries = [];
        this._collectLayoutEntries(this.widgets, 0, 0, this.width, this.height, entries);
        for (let i = entries.length - 1; i >= 0; i--) {
            const { widget, rect } = entries[i];
            if (interactiveOnly && !this._isWidgetInteractive(widget)) continue;
            if (
                x >= rect.x &&
                x <= rect.x + rect.width &&
                y >= rect.y &&
                y <= rect.y + rect.height
            ) {
                return { id: widget.id, widget, rect };
            }
        }
        return null;
    }

    _updateSliderFromPointer(widget, rect, x) {
        const min = widget.min ?? 0;
        const max = widget.max ?? 100;
        const t = clamp((x - rect.x) / Math.max(1, rect.width), 0, 1);
        const nextVal = Math.round(min + t * (max - min));
        if (widget.value !== nextVal) {
            widget.value = nextVal;
            this._dirty = true;
            if (typeof widget.onChange === 'function') {
                widget.onChange(nextVal, widget);
            }
            this._emitUiEvent(widget.eventBinding || 'ui:change', {
                widgetId: widget.id,
                value: nextVal,
                widget
            });
            this.engine?.events?.emit('ui:change', { widgetId: widget.id, value: nextVal, widget });
        }
    }

    _emitUiEvent(signal, payload) {
        if (!signal) return;
        this.engine?.events?.emit(signal, payload);
    }

    /**
     * Feed logical canvas pointer movement into the UI system.
     * @param {number} x
     * @param {number} y
     * @returns {{ consumed: boolean, hoveredId: string | null }}
     */
    handlePointerMove(x, y) {
        this.setCursorPosition(x, y);
        if (!this.enabled) return { consumed: false, hoveredId: null };

        if (this.draggingSliderId) {
            const entries = [];
            this._collectLayoutEntries(this.widgets, 0, 0, this.width, this.height, entries);
            const found = entries.find((e) => e.widget.id === this.draggingSliderId);
            if (found) {
                this._updateSliderFromPointer(found.widget, found.rect, x);
                return { consumed: true, hoveredId: this.draggingSliderId };
            }
        }

        const hit = this.hitTest(x, y, true);
        const nextHovered = hit ? hit.id : null;
        if (nextHovered !== this.hoveredWidgetId) {
            this.hoveredWidgetId = nextHovered;
            this._dirty = true;
            this._cursorTexDirty = true;
        }
        return { consumed: Boolean(hit), hoveredId: nextHovered };
    }

    /**
     * Feed pointer down event in logical canvas coordinates.
     * @param {number} x
     * @param {number} y
     * @param {number} [button=0]
     * @returns {{ consumed: boolean, widgetId: string | null }}
     */
    handlePointerDown(x, y, button = 0) {
        this.setCursorPosition(x, y);
        if (!this.enabled || button !== 0) return { consumed: false, widgetId: null };

        const hit = this.hitTest(x, y, true);
        if (!hit) {
            if (this.activeWidgetId !== null) {
                this.activeWidgetId = null;
                this._dirty = true;
            }
            return { consumed: false, widgetId: null };
        }

        this.activeWidgetId = hit.id;
        this.hoveredWidgetId = hit.id;
        this._dirty = true;

        if (hit.widget && hit.widget.kind === 'slider') {
            this.draggingSliderId = hit.widget.id;
            this._updateSliderFromPointer(hit.widget, hit.rect, x);
            this._cursorTexDirty = true;
        }

        return { consumed: true, widgetId: hit.id };
    }

    /**
     * Feed pointer up event in logical canvas coordinates.
     * @param {number} x
     * @param {number} y
     * @param {number} [button=0]
     * @returns {{ consumed: boolean, clickedId: string | null, signal: string | null }}
     */
    handlePointerUp(x, y, button = 0) {
        this.setCursorPosition(x, y);
        if (!this.enabled || button !== 0) return { consumed: false, clickedId: null, signal: null };

        const wasDragging = this.draggingSliderId;
        const wasActive = this.activeWidgetId;
        this.draggingSliderId = null;
        this.activeWidgetId = null;

        if (wasDragging) {
            this._dirty = true;
            this._cursorTexDirty = true;
            return { consumed: true, clickedId: wasDragging, signal: null };
        }

        if (!wasActive) return { consumed: false, clickedId: null, signal: null };

        this._dirty = true;
        const hit = this.hitTest(x, y, true);
        if (hit && hit.id === wasActive) {
            if (hit.hudAction) {
                if (typeof this._onHudAction === 'function') {
                    this._onHudAction(hit.hudAction);
                }
                this._emitUiEvent(`ui:${hit.hudAction}`, { action: hit.hudAction });
                this.engine?.events?.emit('ui:hudAction', { action: hit.hudAction });
                return { consumed: true, clickedId: hit.id, signal: `ui:${hit.hudAction}` };
            }
            if (hit.widget) {
                if (typeof hit.widget.onClick === 'function') {
                    hit.widget.onClick(hit.widget);
                }
                const signal = hit.widget.eventBinding || 'ui:onClick';
                this._emitUiEvent(signal, { widgetId: hit.widget.id, widget: hit.widget });
                this.engine?.events?.emit('ui:click', { widgetId: hit.widget.id, signal, widget: hit.widget });
                return { consumed: true, clickedId: hit.widget.id, signal };
            }
        }
        return { consumed: true, clickedId: null, signal: null };
    }

    // --- Canvas 2D Rendering ---

    /**
     * Render all UI layers (widgets, HUD, custom drawers, and optionally the software cursor)
     * directly onto any 2D CanvasRenderingContext2D.
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} [width=this.width]
     * @param {number} [height=this.height]
     * @param {{ includeCursor?: boolean, clear?: boolean }} [options]
     */
    renderToContext(ctx, width = this.width, height = this.height, options = {}) {
        if (!ctx) return;
        const w = Math.max(1, width);
        const h = Math.max(1, height);
        const shouldClear = options.clear !== false;
        const includeCursor = options.includeCursor === true;

        if (shouldClear) {
            ctx.clearRect(0, 0, w, h);
        }

        if (!this.enabled) return;

        this._hudInteractiveRects = [];

        // 1. Custom .luui / programmatic widgets
        if (this.showWidgets && this.widgets.length > 0) {
            const entries = [];
            this._collectLayoutEntries(this.widgets, 0, 0, w, h, entries);
            for (const { widget, rect } of entries) {
                this._drawWidget(ctx, widget, rect);
            }
        }

        // 2. Built-in Runtime Gameplay HUD layer (if active)
        if (this.hudState && this.hudState.active) {
            this._drawRuntimeHud(ctx, w, h, this.hudState);
        }

        // 3. Custom canvas drawers
        for (const drawer of this.customDrawers) {
            ctx.save();
            try {
                drawer(ctx, w, h, this);
            } finally {
                ctx.restore();
            }
        }

        // 4. Software in-game cursor (when rendering directly to a 2D canvas rather than WebGL cursor quad)
        if (includeCursor && this.cursor.visible) {
            drawGameCursor(ctx, this.cursor.x, this.cursor.y, {
                ...this.cursor,
                variant: this._resolveCursorVariant()
            });
        }
    }

    _drawWidget(ctx, w, rect) {
        const { x, y, width, height } = rect;
        if (width <= 0 || height <= 0) return;

        const isHovered = this.hoveredWidgetId === w.id;
        const isActive = this.activeWidgetId === w.id;
        const isSelected = this.selectedWidgetId === w.id;
        const radius = w.borderRadius ?? 6;
        const opacity = w.opacity ?? 1;

        ctx.save();
        ctx.globalAlpha = clamp(opacity, 0, 1);

        if (w.kind === 'vignette') {
            const strength = clamp((w.value ?? 50) / 100, 0, 1);
            if (strength > 0.005) {
                const cx = x + width * 0.5;
                const cy = y + height * 0.5;
                const grad = ctx.createRadialGradient(
                    cx, cy, Math.min(width, height) * 0.3,
                    cx, cy, Math.max(width, height) * 0.72
                );
                grad.addColorStop(0, 'rgba(0,0,0,0)');
                grad.addColorStop(1, w.bgColor || 'rgba(220, 38, 38, 0.72)');
                ctx.globalAlpha = strength * opacity;
                ctx.fillStyle = grad;
                ctx.fillRect(x, y, width, height);
            }
            ctx.restore();
            return;
        }

        if (w.kind === 'crosshair') {
            const cx = x + width * 0.5;
            const cy = y + height * 0.5;
            const arm = Math.max(4, Math.min(width, height) * 0.32);
            const gap = 3;
            ctx.strokeStyle = 'rgba(0,0,0,0.85)';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(cx, cy - gap - arm); ctx.lineTo(cx, cy - gap);
            ctx.moveTo(cx, cy + gap); ctx.lineTo(cx, cy + gap + arm);
            ctx.moveTo(cx - gap - arm, cy); ctx.lineTo(cx - gap, cy);
            ctx.moveTo(cx + gap, cy); ctx.lineTo(cx + gap + arm, cy);
            ctx.stroke();

            ctx.strokeStyle = w.textColor || '#f8fafc';
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.fillStyle = w.bgColor || '#ef4444';
            ctx.fillRect(cx - 1, cy - 1, 2, 2);
            ctx.restore();
            return;
        }

        // Background box
        const drawBg = w.kind !== 'text' || (w.bgColor && w.bgColor !== 'transparent');
        if (drawBg) {
            drawRoundedRectPath(ctx, x, y, width, height, radius);
            if (w.kind === 'progressbar' || w.kind === 'slider') {
                ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
            } else {
                ctx.fillStyle = w.bgColor || 'rgba(15, 23, 42, 0.82)';
            }
            ctx.fill();

            if (w.kind === 'button' && (isHovered || isActive)) {
                ctx.fillStyle = isActive ? 'rgba(0, 0, 0, 0.22)' : 'rgba(255, 255, 255, 0.14)';
                ctx.fill();
            }
        }

        // Widget-specific inner visuals
        if (w.kind === 'progressbar') {
            const pct = clamp(((w.value ?? 0) - (w.min ?? 0)) / Math.max(1, (w.max ?? 100) - (w.min ?? 0)), 0, 1);
            if (pct > 0) {
                ctx.save();
                drawRoundedRectPath(ctx, x, y, width, height, radius);
                ctx.clip();
                ctx.fillStyle = w.bgColor || '#16a34a';
                ctx.fillRect(x, y, width * pct, height);
                ctx.restore();
            }
        } else if (w.kind === 'slider') {
            const pct = clamp(((w.value ?? 0) - (w.min ?? 0)) / Math.max(1, (w.max ?? 100) - (w.min ?? 0)), 0, 1);
            const trackY = y + height * 0.5;
            const pad = 10;
            const trackW = Math.max(8, width - pad * 2);
            ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
            drawRoundedRectPath(ctx, x + pad, trackY - 3, trackW, 6, 3);
            ctx.fill();

            ctx.fillStyle = isHovered || isActive ? '#38bdf8' : '#4f8cff';
            drawRoundedRectPath(ctx, x + pad, trackY - 3, trackW * pct, 6, 3);
            ctx.fill();

            const knobX = x + pad + trackW * pct;
            ctx.beginPath();
            ctx.arc(knobX, trackY, isHovered || isActive ? 7 : 6, 0, Math.PI * 2);
            ctx.fillStyle = '#f8fafc';
            ctx.fill();
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 1.5;
            ctx.stroke();
        } else if (w.kind === 'minimap') {
            ctx.save();
            drawRoundedRectPath(ctx, x, y, width, height, radius);
            ctx.clip();
            const cx = x + width * 0.5;
            const cy = y + height * 0.5;
            const maxR = Math.min(width, height) * 0.44;
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
            ctx.lineWidth = 1;
            for (const frac of [0.35, 0.7, 1.0]) {
                ctx.beginPath();
                ctx.arc(cx, cy, maxR * frac, 0, Math.PI * 2);
                ctx.stroke();
            }
            ctx.beginPath();
            ctx.moveTo(cx - maxR, cy); ctx.lineTo(cx + maxR, cy);
            ctx.moveTo(cx, cy - maxR); ctx.lineTo(cx, cy + maxR);
            ctx.stroke();

            // Player directional triangle
            ctx.fillStyle = '#38bdf8';
            ctx.beginPath();
            ctx.moveTo(cx, cy - 6);
            ctx.lineTo(cx + 4.5, cy + 5);
            ctx.lineTo(cx - 4.5, cy + 5);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        } else if (w.kind === 'image' && w.image) {
            ctx.save();
            drawRoundedRectPath(ctx, x, y, width, height, radius);
            ctx.clip();
            try {
                ctx.drawImage(w.image, x, y, width, height);
            } catch {
                // Ignore unloaded image
            }
            ctx.restore();
        } else if (w.kind === 'custom' && typeof w.draw === 'function') {
            w.draw(ctx, rect, { isHovered, isActive, isSelected });
        }

        // Border
        const borderWidth = isSelected ? 2 : (w.borderWidth ?? (w.kind === 'text' ? 0 : 1));
        if (borderWidth > 0) {
            drawRoundedRectPath(ctx, x + 0.5, y + 0.5, Math.max(0, width - 1), Math.max(0, height - 1), radius);
            ctx.strokeStyle = isSelected
                ? '#4f8cff'
                : (w.kind === 'button' && isHovered)
                    ? 'rgba(255, 255, 255, 0.6)'
                    : (w.borderColor || 'rgba(255, 255, 255, 0.2)');
            ctx.lineWidth = borderWidth;
            ctx.stroke();
        }

        // Text labels
        ctx.fillStyle = w.textColor || '#f8fafc';
        ctx.textBaseline = 'middle';

        if (w.kind === 'speedometer') {
            ctx.textAlign = 'center';
            ctx.font = `800 ${w.fontSize ?? 15}px ${MONO_FONT_FAMILY}`;
            ctx.fillText(String(w.value ?? 0), x + width * 0.5, y + height * 0.39);
            ctx.globalAlpha = 0.72 * opacity;
            ctx.font = `700 9px ${MONO_FONT_FAMILY}`;
            ctx.fillText(String(w.text || 'KM/H'), x + width * 0.5, y + height * 0.76);
        } else if (w.kind === 'slider') {
            const label = w.text ? `${w.text}: ${w.value}` : String(w.value);
            ctx.font = `700 10px ${DEFAULT_FONT_FAMILY}`;
            ctx.textAlign = 'center';
            ctx.fillText(label, x + width * 0.5, y + 7);
        } else if (w.kind === 'minimap') {
            if (w.text) {
                ctx.font = `700 9px ${MONO_FONT_FAMILY}`;
                ctx.textAlign = 'left';
                ctx.fillText(w.text, x + 6, y + 10);
            }
        } else if (w.kind !== 'custom') {
            const label = w.text || (w.kind === 'panel' ? '' : w.name);
            if (label) {
                const fontSize = w.fontSize ?? 11;
                const fontWeight = w.fontWeight ?? '700';
                const family = w.fontFamily || DEFAULT_FONT_FAMILY;
                ctx.font = `${fontWeight} ${fontSize}px ${family}`;
                const align = w.textAlign || 'center';
                ctx.textAlign = align;
                const tx = align === 'left' ? x + 8 : align === 'right' ? x + width - 8 : x + width * 0.5;
                ctx.fillText(String(label), tx, y + height * 0.5 + 0.5);
            }
        }

        ctx.restore();
    }

    _drawRuntimeHud(ctx, w, h, hud) {
        ctx.save();

        // 1. Damage flash vignette
        const flash = Number(hud.damageFlash) || 0;
        if (flash > 0.01) {
            const cx = w * 0.5;
            const cy = h * 0.5;
            const grad = ctx.createRadialGradient(
                cx, cy, Math.min(w, h) * 0.24,
                cx, cy, Math.max(w, h) * 0.65
            );
            grad.addColorStop(0, 'rgba(220, 38, 38, 0)');
            grad.addColorStop(1, `rgba(220, 38, 38, ${clamp(flash, 0, 1) * 0.72})`);
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, w, h);
        }

        // 2. FPS Crosshair + Hitmarker
        if (hud.showCrosshair) {
            const cx = Math.round(w * 0.5);
            const cy = Math.round(h * 0.5);
            ctx.save();
            ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
            ctx.fillRect(cx - 2, cy - 12, 4, 9);
            ctx.fillRect(cx - 2, cy + 3, 4, 9);
            ctx.fillRect(cx - 12, cy - 2, 9, 4);
            ctx.fillRect(cx + 3, cy - 2, 9, 4);

            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(cx - 1, cy - 11, 2, 7);
            ctx.fillRect(cx - 1, cy + 4, 2, 7);
            ctx.fillRect(cx - 11, cy - 1, 7, 2);
            ctx.fillRect(cx + 4, cy - 1, 7, 2);

            ctx.fillStyle = '#ef4444';
            ctx.fillRect(cx - 1, cy - 1, 2, 2);

            if (hud.hitmarker && hud.hitmarker !== 'none') {
                ctx.strokeStyle = hud.hitmarker === 'head' ? '#facc15' : '#ef4444';
                ctx.lineWidth = 2;
                const d1 = 5;
                const d2 = 12;
                ctx.beginPath();
                ctx.moveTo(cx - d2, cy - d2); ctx.lineTo(cx - d1, cy - d1);
                ctx.moveTo(cx + d1, cy - d1); ctx.lineTo(cx + d2, cy - d2);
                ctx.moveTo(cx - d2, cy + d2); ctx.lineTo(cx - d1, cy + d1);
                ctx.moveTo(cx + d1, cy + d1); ctx.lineTo(cx + d2, cy + d2);
                ctx.stroke();
            }
            ctx.restore();
        }

        // 3. HP Card (bottom-left)
        const hpBoxW = 176;
        const hpBoxH = 44;
        const hpX = 12;
        const hpY = h - hpBoxH - 12;
        const hp = Math.ceil(hud.hp ?? 100);
        const maxHp = Math.max(1, hud.maxHp ?? 100);
        const hpPct = clamp((hud.hp ?? 100) / maxHp, 0, 1);

        drawRoundedRectPath(ctx, hpX, hpY, hpBoxW, hpBoxH, 8);
        ctx.fillStyle = 'rgba(11, 16, 28, 0.86)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.font = `700 11px ${DEFAULT_FONT_FAMILY}`;
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText('HP', hpX + 10, hpY + 14);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(`${hp} / ${maxHp}`, hpX + hpBoxW - 10, hpY + 14);

        const barX = hpX + 10;
        const barY = hpY + 26;
        const barW = hpBoxW - 20;
        const barH = 8;
        drawRoundedRectPath(ctx, barX, barY, barW, barH, 4);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.fill();
        if (hpPct > 0) {
            drawRoundedRectPath(ctx, barX, barY, Math.max(4, barW * hpPct), barH, 4);
            ctx.fillStyle = (hud.hp ?? 100) > 40 ? '#22c55e' : '#ef4444';
            ctx.fill();
        }

        // 4. Weapon / Ammo Card (bottom-right)
        const ammoBoxW = 148;
        const ammoBoxH = 46;
        const ammoX = w - ammoBoxW - 12;
        const ammoY = h - ammoBoxH - 12;
        drawRoundedRectPath(ctx, ammoX, ammoY, ammoBoxW, ammoBoxH, 8);
        ctx.fillStyle = 'rgba(11, 16, 28, 0.86)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = 'right';
        ctx.font = `700 10px ${DEFAULT_FONT_FAMILY}`;
        ctx.fillStyle = '#38bdf8';
        ctx.fillText(hud.weaponName || '9mm PISTOL', ammoX + ammoBoxW - 12, ammoY + 14);

        ctx.font = `800 17px ${MONO_FONT_FAMILY}`;
        ctx.fillStyle = hud.reloading ? '#facc15' : '#f8fafc';
        ctx.fillText(
            hud.reloading ? 'RELOADING...' : `${hud.ammo ?? 12} / ∞`,
            ammoX + ammoBoxW - 12,
            ammoY + 33
        );

        // 5. Wave / Kills / Score Bar (top-left)
        const statText = `Wave: ${hud.wave ?? 1}   Kills: ${hud.kills ?? 0}   Score: ${hud.score ?? 0}`;
        ctx.font = `700 11px ${DEFAULT_FONT_FAMILY}`;
        const statW = Math.max(196, ctx.measureText(statText).width + 26);
        const statX = 12;
        const statY = 38;
        drawRoundedRectPath(ctx, statX, statY, statW, 26, 8);
        ctx.fillStyle = 'rgba(11, 16, 28, 0.84)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        let curX = statX + 10;
        const drawPair = (label, val, color) => {
            ctx.fillStyle = '#cbd5e1';
            ctx.fillText(label, curX, statY + 13);
            curX += ctx.measureText(label).width + 3;
            ctx.fillStyle = color;
            ctx.fillText(String(val), curX, statY + 13);
            curX += ctx.measureText(String(val)).width + 12;
        };
        drawPair('Wave:', hud.wave ?? 1, '#38bdf8');
        drawPair('Kills:', hud.kills ?? 0, '#ef4444');
        drawPair('Score:', hud.score ?? 0, '#facc15');

        // 6. Toast banner (top-center)
        if (hud.toast) {
            ctx.font = `700 11px ${DEFAULT_FONT_FAMILY}`;
            const tw = ctx.measureText(hud.toast).width + 26;
            const tx = (w - tw) * 0.5;
            const ty = 44;
            drawRoundedRectPath(ctx, tx, ty, tw, 24, 12);
            ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
            ctx.fill();
            ctx.strokeStyle = '#ef4444';
            ctx.stroke();
            ctx.textAlign = 'center';
            ctx.fillStyle = '#ffffff';
            ctx.fillText(hud.toast, w * 0.5, ty + 12.5);
        }

        // 7. Bottom control hint pill
        if (hud.hint && !hud.gameOver) {
            ctx.font = `600 10px ${DEFAULT_FONT_FAMILY}`;
            const hw = Math.min(w - 360, ctx.measureText(hud.hint).width + 22);
            if (hw > 80) {
                const hx = (w - hw) * 0.5;
                const hy = h - 32;
                drawRoundedRectPath(ctx, hx, hy, hw, 20, 10);
                ctx.fillStyle = 'rgba(9, 13, 24, 0.78)';
                ctx.fill();
                ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
                ctx.stroke();
                ctx.save();
                drawRoundedRectPath(ctx, hx, hy, hw, 20, 10);
                ctx.clip();
                ctx.textAlign = 'center';
                ctx.fillStyle = '#cbd5e1';
                ctx.fillText(hud.hint, w * 0.5, hy + 10.5);
                ctx.restore();
            }
        }

        // 8. Game Over full-canvas overlay + interactive Canvas Restart button
        if (hud.gameOver) {
            ctx.fillStyle = 'rgba(10, 12, 20, 0.84)';
            ctx.fillRect(0, 0, w, h);

            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = `800 26px ${DEFAULT_FONT_FAMILY}`;
            ctx.fillStyle = '#ef4444';
            ctx.fillText('YOU DIED', w * 0.5, h * 0.5 - 32);

            ctx.font = `600 13px ${DEFAULT_FONT_FAMILY}`;
            ctx.fillStyle = '#cbd5e1';
            ctx.fillText(
                `Wave ${hud.wave ?? 1} · Kills: ${hud.kills ?? 0} · Score: ${hud.score ?? 0}`,
                w * 0.5,
                h * 0.5 - 2
            );

            const btnW = 168;
            const btnH = 34;
            const btnRect = {
                x: (w - btnW) * 0.5,
                y: h * 0.5 + 22,
                width: btnW,
                height: btnH
            };
            const btnId = '__hud_restart__';
            const isHover = this.hoveredWidgetId === btnId;
            const isDown = this.activeWidgetId === btnId;

            drawRoundedRectPath(ctx, btnRect.x, btnRect.y, btnRect.width, btnRect.height, 7);
            ctx.fillStyle = isDown ? '#1d4ed8' : isHover ? '#60a5fa' : '#3b82f6';
            ctx.fill();
            ctx.strokeStyle = isHover ? '#ffffff' : 'rgba(255, 255, 255, 0.35)';
            ctx.lineWidth = 1.2;
            ctx.stroke();

            ctx.font = `700 12px ${DEFAULT_FONT_FAMILY}`;
            ctx.fillStyle = '#ffffff';
            ctx.fillText('Restart Play Mode', w * 0.5, btnRect.y + btnH * 0.5 + 0.5);

            this._hudInteractiveRects.push({
                id: btnId,
                rect: btnRect,
                hudAction: 'restart'
            });
        }

        ctx.restore();
    }

    // --- WebGL Screen-Space Compositor (single <canvas> output!) ---

    _createTexture(canvas) {
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        tex.needsUpdate = true;
        return tex;
    }

    _ensureWebGLResources() {
        if (!this._enableWebGLComposite || typeof document === 'undefined') return false;
        if (this._overlayScene) return true;

        this._uiCanvas = createCanvasElement(this.width * this.pixelRatio, this.height * this.pixelRatio);
        if (!this._uiCanvas) return false;
        this._uiCtx = this._uiCanvas.getContext('2d');
        if (!this._uiCtx) return false;

        this._uiTexture = this._createTexture(this._uiCanvas);

        this._cursorCanvas = createCanvasElement(96, 96);
        this._cursorCtx = this._cursorCanvas ? this._cursorCanvas.getContext('2d') : null;
        this._cursorTexture = this._cursorCanvas ? this._createTexture(this._cursorCanvas) : null;

        this._overlayScene = new THREE.Scene();
        this._overlayCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

        const uiGeo = new THREE.PlaneGeometry(2, 2);
        const uiMat = new THREE.MeshBasicMaterial({
            map: this._uiTexture,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            toneMapped: false
        });
        this._uiQuad = new THREE.Mesh(uiGeo, uiMat);
        this._uiQuad.frustumCulled = false;
        this._uiQuad.renderOrder = 1000;
        this._overlayScene.add(this._uiQuad);

        if (this._cursorTexture) {
            const curGeo = new THREE.PlaneGeometry(1, 1);
            const curMat = new THREE.MeshBasicMaterial({
                map: this._cursorTexture,
                transparent: true,
                depthTest: false,
                depthWrite: false,
                toneMapped: false
            });
            this._cursorQuad = new THREE.Mesh(curGeo, curMat);
            this._cursorQuad.frustumCulled = false;
            this._cursorQuad.renderOrder = 1001;
            this._cursorQuad.visible = this.cursor.visible;
            this._overlayScene.add(this._cursorQuad);
            this._updateCursorQuadTransform();
        }

        this._dirty = true;
        this._cursorTexDirty = true;
        return true;
    }

    _updateCursorTexture() {
        if (!this._cursorCtx || !this._cursorTexture) return;
        const variant = this._resolveCursorVariant();
        const key = `${variant}|${this.cursor.size}|${this.cursor.color}|${this.cursor.accentColor}|${this.cursor.outlineColor}`;
        if (!this._cursorTexDirty && key === this._lastCursorKey) return;

        this._lastCursorKey = key;
        this._cursorTexDirty = false;

        const ctx = this._cursorCtx;
        const cw = this._cursorCanvas.width;
        const ch = this._cursorCanvas.height;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, cw, ch);

        // Draw cursor with hotspot centered at (48, 48) in 96x96 canvas (2x supersampled -> 48x48 logical px)
        ctx.save();
        ctx.scale(2, 2);
        drawGameCursor(ctx, 24, 24, {
            ...this.cursor,
            variant
        });
        ctx.restore();

        this._cursorTexture.needsUpdate = true;
    }

    _updateCursorQuadTransform() {
        if (!this._cursorQuad) return;
        const logicalQuadSize = 48; // 96px / 2x supersampling, hotspot at center (24, 24)
        const scaleX = (logicalQuadSize / Math.max(1, this.width)) * 2;
        const scaleY = (logicalQuadSize / Math.max(1, this.height)) * 2;
        const ndcX = (this.cursor.x / Math.max(1, this.width)) * 2 - 1;
        const ndcY = 1 - (this.cursor.y / Math.max(1, this.height)) * 2;
        this._cursorQuad.scale.set(scaleX, scaleY, 1);
        this._cursorQuad.position.set(ndcX, ndcY, 0);
        this._cursorQuad.visible = Boolean(this.cursor.visible);
    }

    hasVisibleContent() {
        if (!this.enabled) return false;
        if (this.cursor.visible) return true;
        if (this.hudState && this.hudState.active) return true;
        if (this.customDrawers.length > 0) return true;
        return this.showWidgets && this.widgets.some((w) => w.visible !== false);
    }

    /**
     * Composite the Canvas UI and software cursor on top of a Three.js WebGLRenderer frame.
     * Re-rasterizes the 2D UI layer ONLY when dirty; cursor moves are pure GPU quad transforms.
     * @param {THREE.WebGLRenderer} webglRenderer
     */
    renderWebGL(webglRenderer) {
        if (!webglRenderer || !this.enabled || !this.hasVisibleContent()) return;
        if (!this._ensureWebGLResources()) return;

        // Re-draw 2D UI layer only when dirty
        if (this._dirty && this._uiCtx && this._uiTexture) {
            this._uiCtx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
            this.renderToContext(this._uiCtx, this.width, this.height, {
                includeCursor: false,
                clear: true
            });
            this._uiTexture.needsUpdate = true;
            this._dirty = false;
        }

        // Update GPU software cursor quad (zero full-screen upload!)
        if (this.cursor.visible) {
            this._updateCursorTexture();
            this._updateCursorQuadTransform();
        } else if (this._cursorQuad) {
            this._cursorQuad.visible = false;
        }

        const prevAutoClear = webglRenderer.autoClear;
        webglRenderer.autoClear = false;
        webglRenderer.clearDepth();
        webglRenderer.render(this._overlayScene, this._overlayCamera);
        webglRenderer.autoClear = prevAutoClear;
    }

    dispose() {
        if (this._uiQuad) {
            this._uiQuad.geometry.dispose();
            this._uiQuad.material.dispose();
            this._uiQuad = null;
        }
        if (this._cursorQuad) {
            this._cursorQuad.geometry.dispose();
            this._cursorQuad.material.dispose();
            this._cursorQuad = null;
        }
        if (this._uiTexture) {
            this._uiTexture.dispose();
            this._uiTexture = null;
        }
        if (this._cursorTexture) {
            this._cursorTexture.dispose();
            this._cursorTexture = null;
        }
        this._overlayScene = null;
        this._overlayCamera = null;
        this._uiCanvas = null;
        this._uiCtx = null;
        this._cursorCanvas = null;
        this._cursorCtx = null;
        this.widgets = [];
        this.customDrawers = [];
        this._hudInteractiveRects = [];
    }
}

export default UICanvas;
