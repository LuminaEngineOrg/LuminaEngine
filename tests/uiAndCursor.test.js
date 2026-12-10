import test from 'node:test';
import assert from 'node:assert/strict';

import {
    Engine,
    InputManager,
    UICanvas,
    computeWidgetRect,
    drawGameCursor
} from '../lumina/index.js';

function createMock2DContext() {
    const calls = [];
    const noop = (name) => (...args) => calls.push({ name, args });
    return {
        calls,
        globalAlpha: 1,
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        lineJoin: 'miter',
        lineCap: 'butt',
        font: '',
        textAlign: 'left',
        textBaseline: 'alphabetic',
        shadowColor: '',
        shadowBlur: 0,
        shadowOffsetX: 0,
        shadowOffsetY: 0,
        save: noop('save'),
        restore: noop('restore'),
        translate: noop('translate'),
        scale: noop('scale'),
        clearRect: noop('clearRect'),
        fillRect: noop('fillRect'),
        strokeRect: noop('strokeRect'),
        beginPath: noop('beginPath'),
        closePath: noop('closePath'),
        rect: noop('rect'),
        roundRect: noop('roundRect'),
        moveTo: noop('moveTo'),
        lineTo: noop('lineTo'),
        arc: noop('arc'),
        arcTo: noop('arcTo'),
        fill: noop('fill'),
        stroke: noop('stroke'),
        clip: noop('clip'),
        fillText: noop('fillText'),
        drawImage: noop('drawImage'),
        setTransform: noop('setTransform'),
        measureText: (t) => ({ width: String(t).length * 7 }),
        createRadialGradient: () => ({ addColorStop: noop('addColorStop') })
    };
}

test('computeWidgetRect resolves all anchor modes accurately', () => {
    const tl = computeWidgetRect({ anchor: 'top-left', offsetX: 10, offsetY: 20, width: 100, height: 40 }, 800, 600);
    assert.deepEqual(tl, { x: 10, y: 20, width: 100, height: 40 });

    const br = computeWidgetRect({ anchor: 'bottom-right', offsetX: 15, offsetY: 25, width: 100, height: 40 }, 800, 600);
    assert.deepEqual(br, { x: 685, y: 535, width: 100, height: 40 });

    const c = computeWidgetRect({ anchor: 'center', offsetX: 0, offsetY: -10, width: 200, height: 100 }, 800, 600);
    assert.deepEqual(c, { x: 300, y: 240, width: 200, height: 100 });

    const stretch = computeWidgetRect({ anchor: 'stretch', offsetX: 10, offsetY: 12 }, 800, 600);
    assert.deepEqual(stretch, { x: 10, y: 12, width: 780, height: 576 });
});

test('UICanvas renders widgets, Runtime HUD, and software cursor onto 2D Canvas without HTML DOM', () => {
    const engine = new Engine(null, { headless: true });
    const ui = engine.ui;
    ui.setSize(800, 600);

    const emitted = [];
    engine.events.on('ui:togglePause', (payload) => emitted.push(payload));

    ui.loadDocument({
        showInGameView: true,
        widgets: [
            {
                id: 'btn-pause',
                kind: 'button',
                name: 'Pause',
                anchor: 'top-left',
                offsetX: 20,
                offsetY: 20,
                width: 100,
                height: 30,
                text: 'PAUSE',
                bgColor: '#2563eb',
                textColor: '#fff',
                eventBinding: 'ui:togglePause',
                visible: true
            },
            {
                id: 'slider-vol',
                kind: 'slider',
                name: 'Volume',
                anchor: 'top-left',
                offsetX: 20,
                offsetY: 80,
                width: 200,
                height: 24,
                text: 'VOL',
                value: 50,
                eventBinding: 'audio:volume',
                visible: true
            }
        ]
    });

    // Hover & click Pause button via Canvas UI hit-testing
    const hoverRes = ui.handlePointerMove(50, 35);
    assert.equal(hoverRes.consumed, true);
    assert.equal(hoverRes.hoveredId, 'btn-pause');

    const downRes = ui.handlePointerDown(50, 35, 0);
    assert.equal(downRes.consumed, true);
    const upRes = ui.handlePointerUp(50, 35, 0);
    assert.equal(upRes.clickedId, 'btn-pause');
    assert.equal(upRes.signal, 'ui:togglePause');
    assert.equal(emitted.length, 1);

    // Drag slider to 75% (x = 20 + 150 = 170)
    ui.handlePointerDown(170, 92, 0);
    assert.equal(ui.getWidget('slider-vol').value, 75);
    ui.handlePointerUp(170, 92, 0);

    // Enable Runtime HUD + Game Over screen and render to mock 2D context with software cursor
    let restarted = false;
    ui._onHudAction = (action) => {
        if (action === 'restart') restarted = true;
    };
    ui.setHudState({
        active: true,
        hp: 0,
        maxHp: 100,
        ammo: 5,
        wave: 3,
        kills: 14,
        score: 1850,
        damageFlash: 0.6,
        showCrosshair: false,
        gameOver: true
    });
    ui.setCursorVisible(true);
    ui.setCursorPosition(400, 300);

    const ctx = createMock2DContext();
    ui.renderToContext(ctx, 800, 600, { includeCursor: true });

    const textCalls = ctx.calls.filter((c) => c.name === 'fillText').map((c) => c.args[0]);
    assert.ok(textCalls.includes('PAUSE'));
    assert.ok(textCalls.includes('YOU DIED'));
    assert.ok(textCalls.includes('Restart Play Mode'));

    // Click Canvas Game Over "Restart Play Mode" button (centered at x=400, y=300+22+17=339)
    const restartDown = ui.handlePointerDown(400, 339, 0);
    assert.equal(restartDown.consumed, true);
    ui.handlePointerUp(400, 339, 0);
    assert.equal(restarted, true);

    // Also verify standalone drawGameCursor variants
    drawGameCursor(ctx, 100, 100, { variant: 'crosshair' });
    drawGameCursor(ctx, 120, 120, { variant: 'grab' });

    engine.dispose();
});

test('InputManager native cursor capture, safe-zone warp deduplication, and automatic game cursor switching', () => {
    const ui = new UICanvas(null, { width: 800, height: 600, enableWebGLComposite: false });
    const bridgeCalls = [];
    const mockBridge = {
        isAvailable: () => true,
        capture: (opts) => {
            bridgeCalls.push({ op: 'capture', opts });
            return true;
        },
        release: (opts) => {
            bridgeCalls.push({ op: 'release', opts });
        },
        warp: (x, y) => {
            bridgeCalls.push({ op: 'warp', x, y });
        }
    };

    const fakeCanvas = {
        style: { cursor: '' },
        getBoundingClientRect: () => ({ left: 100, top: 50, right: 900, bottom: 650, width: 800, height: 600 }),
        addEventListener: () => {},
        removeEventListener: () => {}
    };

    const input = new InputManager(fakeCanvas, {
        active: true,
        initialCursorMode: 'ui',
        autoHideSystemCursor: true,
        nativeCursorBridge: mockBridge,
        uiCanvas: ui
    });

    // In active 'ui' mode, real OS cursor is automatically hidden over the canvas
    assert.equal(fakeCanvas.style.cursor, 'none');
    assert.equal(input.getCursorMode(), 'ui');

    // Capture cursor natively for FPS camera look
    input.captureCursor();
    assert.equal(input.getCursorMode(), 'locked');
    assert.equal(input.isPointerLocked(), true);
    assert.equal(ui.cursor.visible, false);
    assert.equal(bridgeCalls[0].op, 'capture');
    assert.deepEqual(bridgeCalls[0].opts, { hideCursor: true, centerX: 500, centerY: 350 });

    // Simulate landing at center (warp event ignored -> 0 delta)
    input._handleNativeLockedMouseMove({ clientX: 500, clientY: 350, movementX: 0, movementY: 0 });
    assert.deepEqual(input.getMouseDelta(), { x: 0, y: 0 });

    // Real mouse move inside safe inner zone -> accumulates exact delta, zero warp IPC
    input._handleNativeLockedMouseMove({ clientX: 525, clientY: 340, movementX: 25, movementY: -10 });
    assert.deepEqual(input.getMouseDelta(), { x: 25, y: -10 });
    assert.equal(bridgeCalls.filter((c) => c.op === 'warp').length, 0);

    // Move close to canvas edge -> triggers native warp to center (500, 350)
    input._handleNativeLockedMouseMove({ clientX: 890, clientY: 340, movementX: 365, movementY: 0 });
    const warps = bridgeCalls.filter((c) => c.op === 'warp');
    assert.equal(warps.length, 1);
    assert.deepEqual({ x: warps[0].x, y: warps[0].y }, { x: 500, y: 350 });

    // Synthetic warp return event at (500, 350) is deduplicated (does NOT subtract 390 from delta)
    const beforeReturn = { ...input.getMouseDelta() };
    input._handleNativeLockedMouseMove({ clientX: 500, clientY: 350, movementX: -390, movementY: 10 });
    assert.deepEqual(input.getMouseDelta(), beforeReturn);

    // Release cursor inside active game -> switches to 'ui' mode & draws in-game software cursor
    input.releaseCursor({ showGameCursor: true });
    assert.equal(input.getCursorMode(), 'ui');
    assert.equal(input.isPointerLocked(), false);
    assert.equal(ui.cursor.visible, true);
    assert.equal(fakeCanvas.style.cursor, 'none');
    assert.equal(bridgeCalls.some((c) => c.op === 'release'), true);

    // Deactivate game (back to Editor) -> switches to 'system', restores OS cursor, hides in-game cursor
    input.setActive(false);
    assert.equal(input.getCursorMode(), 'system');
    assert.equal(ui.cursor.visible, false);
    assert.equal(fakeCanvas.style.cursor, '');

    input.dispose();
    ui.dispose();
});
