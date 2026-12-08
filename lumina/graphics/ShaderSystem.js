// lumina/graphics/ShaderSystem.js
// Manages CustomMaterials, automatic system uniforms, hot-reloading,
// LuBench shader presets, and LuBench ShaderGraph compilation
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';
import { CustomMaterial, DEFAULT_VERTEX_SHADER, validateGLSL } from './CustomMaterial.js';

export const LUBENCH_SHADER_PRESETS = {
    Hologram_Scan: {
        name: 'Hologram_Scan',
        transparent: true,
        vertexShader: DEFAULT_VERTEX_SHADER,
        fragmentShader: `uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uSpeed;
uniform float uIntensity;

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewPos;

void main() {
    vec3 viewDir = normalize(vViewPos);
    float fresnel = pow(1.0 - abs(dot(normalize(vNormal), viewDir)), 2.2);
    float scan = sin(vUv.y * 45.0 - uTime * uSpeed * 5.0) * 0.5 + 0.5;
    float pulse = 0.75 + 0.25 * sin(uTime * uSpeed * 2.0);
    vec3 col = mix(uColorA, uColorB, fresnel) * (0.65 + scan * 0.45 * uIntensity) * pulse;
    gl_FragColor = vec4(col, 0.92);
}`,
        uniforms: {
            colorA: '#0a2540',
            colorB: '#38e8ff',
            speed: 1.2,
            intensity: 1.1
        }
    },
    Plasma_Wave: {
        name: 'Plasma_Wave',
        transparent: false,
        vertexShader: `uniform float uTime;
uniform float uSpeed;
uniform float uIntensity;

varying vec2 vUv;
varying vec3 vNormal;

void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec3 displaced = position + normal * (sin(position.y * 5.0 + uTime * uSpeed * 2.5) * 0.05 * uIntensity);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
}`,
        fragmentShader: `uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uSpeed;
uniform float uIntensity;

varying vec2 vUv;
varying vec3 vNormal;

void main() {
    float t = uTime * uSpeed;
    float wave = sin(vUv.x * 10.0 + t) + cos(vUv.y * 10.0 - t * 1.3);
    wave = (wave * 0.25 + 0.5) * uIntensity;
    vec3 col = mix(uColorA, uColorB, clamp(wave, 0.0, 1.0));
    gl_FragColor = vec4(col, 1.0);
}`,
        uniforms: {
            colorA: '#5118ff',
            colorB: '#ff52a8',
            speed: 1.0,
            intensity: 1.0
        }
    },
    Toon_Rim: {
        name: 'Toon_Rim',
        transparent: false,
        vertexShader: DEFAULT_VERTEX_SHADER,
        fragmentShader: `uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uIntensity;

varying vec3 vNormal;
varying vec3 vViewPos;

void main() {
    vec3 n = normalize(vNormal);
    vec3 lightDir = normalize(vec3(0.6, 0.85, 0.5));
    float ndl = dot(n, lightDir);
    float band = ndl > 0.55 ? 1.0 : (ndl > 0.1 ? 0.62 : 0.28);

    vec3 viewDir = normalize(vViewPos);
    float rim = smoothstep(0.6, 0.95, 1.0 - max(dot(n, viewDir), 0.0));

    vec3 col = uColorA * band + uColorB * rim * uIntensity;
    gl_FragColor = vec4(col, 1.0);
}`,
        uniforms: {
            colorA: '#ff7849',
            colorB: '#fff0b3',
            speed: 1.0,
            intensity: 0.75
        }
    }
};

function hexToGlslVec3(hex) {
    const c = new THREE.Color(hex || '#ffffff');
    return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
}

function numToGlsl(v, fallback = 0) {
    const n = Number(v);
    if (!Number.isFinite(n)) return `${fallback.toFixed(4)}`;
    return Number.isInteger(n) ? `${n}.0` : `${n.toFixed(4)}`;
}

function castExpr(expr, fromType, toType) {
    if (fromType === toType) return expr;
    if (fromType === 'float' && toType === 'vec2') return `vec2(${expr})`;
    if (fromType === 'float' && toType === 'vec3') return `vec3(${expr})`;
    if (fromType === 'float' && toType === 'vec4') return `vec4(vec3(${expr}), 1.0)`;
    if (fromType === 'vec3' && toType === 'float') return `dot(${expr}, vec3(0.299, 0.587, 0.114))`;
    if (fromType === 'vec3' && toType === 'vec4') return `vec4(${expr}, 1.0)`;
    if (fromType === 'vec4' && toType === 'vec3') return `(${expr}).rgb`;
    if (fromType === 'vec4' && toType === 'float') return `(${expr}).r`;
    if (fromType === 'vec2' && toType === 'float') return `(${expr}).x`;
    if (fromType === 'vec2' && toType === 'vec3') return `vec3(${expr}, 0.0)`;
    return expr;
}

const NOISE_GLSL_HELPERS = `
float luHash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}
float luValueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = luHash21(i);
    float b = luHash21(i + vec2(1.0, 0.0));
    float c = luHash21(i + vec2(0.0, 1.0));
    float d = luHash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float luFbm(vec2 p) {
    float val = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
        val += amp * luValueNoise(p);
        p *= 2.03;
        amp *= 0.5;
    }
    return val;
}
float luVoronoi(vec2 x) {
    vec2 n = floor(x);
    vec2 f = fract(x);
    float md = 8.0;
    for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = vec2(luHash21(n + g), luHash21(n + g + 17.3));
            vec2 r = g + o - f;
            md = min(md, dot(r, r));
        }
    }
    return sqrt(md);
}
`;

/**
 * Compile a LuBench exported ShaderGraphData ({ nodes, edges }) into GLSL vertex & fragment shaders.
 * Supports PBR & Unlit outputs and all standard LuBench shader graph nodes.
 *
 * @param {{ nodes: Array<any>, edges: Array<any> }} graph
 * @returns {{ vertexShader: string, fragmentShader: string, outputMode: 'pbr'|'unlit', transparent: boolean, warnings: string[] }}
 */
export function compileLuBenchShaderGraph(graph) {
    const warnings = [];
    const nodes = graph?.nodes ?? [];
    const edges = graph?.edges ?? [];

    const nodeById = new Map(nodes.map(n => [n.id, n]));
    const outputNode = nodes.find(n => n.type === 'pbr_output' || n.type === 'unlit_output');
    if (!outputNode) {
        warnings.push('Shader graph has no pbr_output or unlit_output node; using fallback shader.');
        return {
            vertexShader: DEFAULT_VERTEX_SHADER,
            fragmentShader: `uniform vec3 uColorA; void main() { gl_FragColor = vec4(uColorA, 1.0); }`,
            outputMode: 'unlit',
            transparent: false,
            warnings
        };
    }

    const incoming = new Map();
    for (const e of edges) {
        incoming.set(`${e.toNode}:${e.toPort}`, e);
    }

    const lines = [];
    const emitted = new Map();
    let varCounter = 0;

    const evalPort = (nodeId, portId, expectedType, fallbackExpr) => {
        const edge = incoming.get(`${nodeId}:${portId}`);
        if (!edge) return fallbackExpr;
        const src = evalNodeOutput(edge.fromNode, edge.fromPort);
        if (!src) return fallbackExpr;
        return castExpr(src.expr, src.type, expectedType);
    };

    const evalNodeOutput = (nodeId, portId) => {
        const cacheKey = `${nodeId}:${portId}`;
        if (emitted.has(cacheKey)) return emitted.get(cacheKey);

        const node = nodeById.get(nodeId);
        if (!node) return null;
        const p = node.params ?? {};
        const vName = `n_${++varCounter}`;

        const store = (type, expr) => {
            const res = { type, expr };
            emitted.set(cacheKey, res);
            return res;
        };

        switch (node.type) {
            case 'time': {
                const scale = numToGlsl(p.scale ?? 1.0);
                const tExpr = p.useSpeed !== false ? `(uTime * uSpeed * ${scale})` : `(uTime * ${scale})`;
                if (portId === 'sin') return store('float', `(sin(${tExpr}) * 0.5 + 0.5)`);
                if (portId === 'cos') return store('float', `(cos(${tExpr}) * 0.5 + 0.5)`);
                return store('float', tExpr);
            }
            case 'uv': {
                const sx = numToGlsl(p.tileX ?? 1);
                const sy = numToGlsl(p.tileY ?? 1);
                const ox = numToGlsl(p.offsetX ?? 0);
                const oy = numToGlsl(p.offsetY ?? 0);
                return store('vec2', `(vUv * vec2(${sx}, ${sy}) + vec2(${ox}, ${oy}))`);
            }
            case 'color':
                return store('vec3', hexToGlslVec3(p.color ?? '#ffffff'));
            case 'float':
                return store('float', numToGlsl(p.value ?? 0.5));
            case 'uniform_color':
                return store('vec3', p.slot === 'uColorB' ? 'uColorB' : 'uColorA');
            case 'uniform_float':
                return store('float', p.slot === 'uSpeed' ? 'uSpeed' : 'uIntensity');
            case 'normal_world': {
                if (portId === 'viewDir') return store('vec3', 'normalize(vViewPos)');
                if (portId === 'worldPos') return store('vec3', 'vWorldPos');
                return store('vec3', 'normalize(vWorldNormal)');
            }
            case 'texture_sample': {
                const uv = evalPort(nodeId, 'uv', 'vec2', 'vUv');
                const tile = numToGlsl(p.tile ?? 1.0);
                lines.push(`vec4 ${vName} = texture2D(uTex0, (${uv}) * ${tile});`);
                if (portId === 'alpha') return store('float', `${vName}.a`);
                if (portId === 'r') return store('float', `${vName}.r`);
                if (portId === 'g') return store('float', `${vName}.g`);
                if (portId === 'b') return store('float', `${vName}.b`);
                return store('vec3', `${vName}.rgb`);
            }
            case 'fresnel': {
                const power = evalPort(nodeId, 'power', 'float', numToGlsl(p.power ?? 2.5));
                const nrm = evalPort(nodeId, 'normal', 'vec3', 'normalize(vWorldNormal)');
                const bias = numToGlsl(p.bias ?? 0.0);
                const base = `clamp(${bias} + pow(1.0 - clamp(abs(dot(normalize(${nrm}), normalize(vViewPos))), 0.0, 1.0), ${power}), 0.0, 1.0)`;
                return store('float', p.invert ? `(1.0 - ${base})` : base);
            }
            case 'noise': {
                const uv = evalPort(nodeId, 'uv', 'vec2', 'vUv');
                const scale = evalPort(nodeId, 'scale', 'float', numToGlsl(p.scale ?? 5.0));
                const offset = evalPort(nodeId, 'offset', 'vec2', 'vec2(0.0)');
                const contrast = numToGlsl(p.contrast ?? 1.0);
                const mode = p.mode ?? 'fbm';
                let raw;
                if (mode === 'voronoi' || mode === 'cellular') raw = `luVoronoi((${uv}) * (${scale}) + (${offset}))`;
                else if (mode === 'wave') raw = `(sin(((${uv}).x + (${uv}).y) * (${scale}) + (${offset}).x) * 0.5 + 0.5)`;
                else if (mode === 'value') raw = `luValueNoise((${uv}) * (${scale}) + (${offset}))`;
                else raw = `luFbm((${uv}) * (${scale}) + (${offset}))`;
                lines.push(`float ${vName} = clamp((${raw} - 0.5) * ${contrast} + 0.5, 0.0, 1.0);`);
                return store('float', vName);
            }
            case 'checker': {
                const uv = evalPort(nodeId, 'uv', 'vec2', 'vUv');
                const scale = numToGlsl(p.scale ?? 32.0);
                const thickness = numToGlsl(p.thickness ?? 0.25);
                if (p.mode === 'checker') {
                    lines.push(`vec2 ${vName}_c = floor((${uv}) * ${scale});`);
                    lines.push(`float ${vName} = mod(${vName}_c.x + ${vName}_c.y, 2.0);`);
                } else if (p.mode === 'grid') {
                    lines.push(`vec2 ${vName}_g = abs(fract((${uv}) * ${scale} - 0.5) - 0.5) / ${thickness};`);
                    lines.push(`float ${vName} = 1.0 - clamp(min(${vName}_g.x, ${vName}_g.y), 0.0, 1.0);`);
                } else {
                    lines.push(`float ${vName} = step(1.0 - ${thickness}, fract((${uv}).y * ${scale}));`);
                }
                return store('float', vName);
            }
            case 'gradient': {
                const t = evalPort(nodeId, 't', 'float', 'vUv.y');
                const cA = hexToGlslVec3(p.colorA ?? '#0b1d45');
                const cB = hexToGlslVec3(p.colorB ?? '#38bdf8');
                const cC = hexToGlslVec3(p.colorC ?? '#f472b6');
                const mid = numToGlsl(Math.max(0.01, Math.min(0.99, Number(p.midPoint ?? 0.5))));
                lines.push(`float ${vName}_t = clamp(${t}, 0.0, 1.0);`);
                lines.push(`vec3 ${vName} = ${vName}_t < ${mid} ? mix(${cA}, ${cB}, ${vName}_t / ${mid}) : mix(${cB}, ${cC}, (${vName}_t - ${mid}) / (1.0 - ${mid}));`);
                return store('vec3', vName);
            }
            case 'math': {
                const a = evalPort(nodeId, 'a', 'float', numToGlsl(p.a ?? 1.0));
                const b = evalPort(nodeId, 'b', 'float', numToGlsl(p.b ?? 1.0));
                const op = p.op ?? 'mul';
                let expr = `((${a}) * (${b}))`;
                if (op === 'add') expr = `((${a}) + (${b}))`;
                else if (op === 'sub') expr = `((${a}) - (${b}))`;
                else if (op === 'div') expr = `((${a}) / max(abs(${b}), 0.0001))`;
                else if (op === 'pow') expr = `pow(max(${a}, 0.0001), ${b})`;
                else if (op === 'sin') expr = `sin(${a})`;
                else if (op === 'cos') expr = `cos(${a})`;
                else if (op === 'abs') expr = `abs(${a})`;
                else if (op === 'min') expr = `min(${a}, ${b})`;
                else if (op === 'max') expr = `max(${a}, ${b})`;
                else if (op === 'step') expr = `step(${b}, ${a})`;
                else if (op === 'fract') expr = `fract(${a})`;
                if (p.clampOut) expr = `clamp(${expr}, 0.0, 1.0)`;
                lines.push(`float ${vName} = ${expr};`);
                return store('float', vName);
            }
            case 'mix': {
                const a = evalPort(nodeId, 'a', 'vec3', hexToGlslVec3(p.colorA ?? '#1e293b'));
                const b = evalPort(nodeId, 'b', 'vec3', hexToGlslVec3(p.colorB ?? '#38e8ff'));
                const t = evalPort(nodeId, 't', 'float', numToGlsl(p.factor ?? 0.5));
                lines.push(`vec3 ${vName} = mix(${a}, ${b}, clamp(${t}, 0.0, 1.0));`);
                return store('vec3', vName);
            }
            case 'smoothstep': {
                const x = evalPort(nodeId, 'x', 'float', 'vUv.y');
                const e0 = numToGlsl(p.edge0 ?? 0.2);
                const e1 = numToGlsl(p.edge1 ?? 0.8);
                return store('float', `smoothstep(${e0}, ${e1}, ${x})`);
            }
            case 'remap': {
                const x = evalPort(nodeId, 'x', 'float', '0.5');
                const inMin = numToGlsl(p.inMin ?? 0);
                const inMax = numToGlsl(p.inMax ?? 1);
                const outMin = numToGlsl(p.outMin ?? 0);
                const outMax = numToGlsl(p.outMax ?? 1);
                let expr = `mix(${outMin}, ${outMax}, ((${x}) - ${inMin}) / max(${inMax} - ${inMin}, 0.0001))`;
                if (p.clampOut) expr = `clamp(${expr}, min(${outMin}, ${outMax}), max(${outMin}, ${outMax}))`;
                lines.push(`float ${vName} = ${expr};`);
                return store('float', vName);
            }
            case 'split': {
                const vec = evalPort(nodeId, 'vec', 'vec3', 'vec3(0.0)');
                const comp = portId === 'y' || portId === 'g' ? 'y' : (portId === 'z' || portId === 'b' ? 'z' : 'x');
                return store('float', `(${vec}).${comp}`);
            }
            case 'combine': {
                const x = evalPort(nodeId, 'x', 'float', numToGlsl(p.x ?? 0));
                const y = evalPort(nodeId, 'y', 'float', numToGlsl(p.y ?? 0));
                const z = evalPort(nodeId, 'z', 'float', numToGlsl(p.z ?? 0));
                if (portId === 'vec2') return store('vec2', `vec2(${x}, ${y})`);
                return store('vec3', `vec3(${x}, ${y}, ${z})`);
            }
            case 'uv_transform': {
                const uv = evalPort(nodeId, 'uv', 'vec2', 'vUv');
                const t = evalPort(nodeId, 'time', 'float', 'uTime');
                const sx = numToGlsl(p.scrollX ?? 0);
                const sy = numToGlsl(p.scrollY ?? 0);
                const sc = numToGlsl(p.scale ?? 1);
                lines.push(`vec2 ${vName} = (${uv}) * ${sc} + vec2(${sx}, ${sy}) * (${t});`);
                return store('vec2', vName);
            }
            case 'vec_math': {
                const a = evalPort(nodeId, 'a', 'vec3', 'vec3(0.0)');
                const b = evalPort(nodeId, 'b', 'vec3', 'vec3(1.0)');
                const op = p.op ?? 'add';
                if (op === 'dot') return store('float', `dot(${a}, ${b})`);
                if (op === 'cross') return store('vec3', `cross(${a}, ${b})`);
                if (op === 'normalize') return store('vec3', `normalize(${a})`);
                if (op === 'mul') return store('vec3', `((${a}) * (${b}))`);
                if (op === 'sub') return store('vec3', `((${a}) - (${b}))`);
                return store('vec3', `((${a}) + (${b}))`);
            }
            default:
                warnings.push(`Unsupported shader graph node type "${node.type}".`);
                return store('float', '0.0');
        }
    };

    const outParams = outputNode.params ?? {};
    const alphaClip = Number(outParams.alphaClip ?? 0);
    let finalBody = '';
    let transparent = false;

    if (outputNode.type === 'pbr_output') {
        const baseColor = evalPort(outputNode.id, 'baseColor', 'vec3', hexToGlslVec3(outParams.baseColor ?? '#888888'));
        const metallic = evalPort(outputNode.id, 'metallic', 'float', numToGlsl(outParams.metallic ?? 0.0));
        const roughness = evalPort(outputNode.id, 'roughness', 'float', numToGlsl(outParams.roughness ?? 0.5));
        const emissive = evalPort(outputNode.id, 'emissive', 'vec3', hexToGlslVec3(outParams.emissive ?? '#000000'));
        const ao = evalPort(outputNode.id, 'ao', 'float', numToGlsl(outParams.ao ?? 1.0));
        const alpha = evalPort(outputNode.id, 'alpha', 'float', numToGlsl(outParams.alpha ?? 1.0));
        const emissiveStrength = numToGlsl(outParams.emissiveStrength ?? 1.0);
        transparent = Number(outParams.alpha ?? 1.0) < 0.999 || incoming.has(`${outputNode.id}:alpha`);

        finalBody = `
    vec3 baseCol = ${baseColor};
    float metal = clamp(${metallic}, 0.0, 1.0);
    float rough = clamp(${roughness}, 0.05, 1.0);
    vec3 emCol = (${emissive}) * ${emissiveStrength};
    float aoVal = clamp(${ao}, 0.0, 1.0);
    float outAlpha = clamp(${alpha}, 0.0, 1.0);
    ${alphaClip > 0 ? `if (outAlpha < ${numToGlsl(alphaClip)}) discard;` : ''}

    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(vViewPos);
    vec3 L = normalize(vec3(0.55, 0.8, 0.45));
    vec3 H = normalize(L + V);
    float ndl = max(dot(N, L), 0.0);
    float ndh = max(dot(N, H), 0.0);
    float specPow = mix(96.0, 6.0, rough);
    vec3 F0 = mix(vec3(0.04), baseCol, metal);
    vec3 spec = F0 * pow(ndh, specPow) * (1.2 - rough * 0.8);
    vec3 diff = baseCol * (1.0 - metal * 0.85) * (0.28 + 0.72 * ndl);
    vec3 finalCol = (diff + spec) * aoVal + emCol;
    gl_FragColor = vec4(finalCol, outAlpha);`;
    } else {
        const color = evalPort(outputNode.id, 'color', 'vec3', hexToGlslVec3(outParams.color ?? '#ffffff'));
        const alpha = evalPort(outputNode.id, 'alpha', 'float', numToGlsl(outParams.alpha ?? 1.0));
        transparent = Number(outParams.alpha ?? 1.0) < 0.999 || incoming.has(`${outputNode.id}:alpha`);

        finalBody = `
    vec3 outCol = ${color};
    float outAlpha = clamp(${alpha}, 0.0, 1.0);
    ${alphaClip > 0 ? `if (outAlpha < ${numToGlsl(alphaClip)}) discard;` : ''}
    gl_FragColor = vec4(outCol, outAlpha);`;
    }

    const vertexShader = `uniform float uTime;
uniform float uSpeed;
uniform float uIntensity;
varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec3 vViewPos;

void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vec4 mvPos = viewMatrix * wp;
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
}`;

    const fragmentShader = `uniform float uTime;
uniform float uDeltaTime;
uniform vec2 uResolution;
uniform vec3 uCameraPos;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uSpeed;
uniform float uIntensity;
uniform sampler2D uTex0;

varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec3 vViewPos;
${NOISE_GLSL_HELPERS}
void main() {
    ${lines.join('\n    ')}
${finalBody}
}`;

    return {
        vertexShader,
        fragmentShader,
        outputMode: outputNode.type === 'pbr_output' ? 'pbr' : 'unlit',
        transparent,
        warnings
    };
}

export class ShaderSystem {
    /**
     * @param {import('../core/Engine.js').Engine|null} [engine=null]
     */
    constructor(engine = null) {
        this.engine = engine;
        /** @type {Map<string, CustomMaterial>} */
        this._named = new Map();
        /** @type {Set<CustomMaterial>} */
        this._materials = new Set();
        /** @type {Map<string, Object>} */
        this._presets = new Map(Object.entries(LUBENCH_SHADER_PRESETS));

        this._resolution = new THREE.Vector2(1, 1);
        this._cameraPos = new THREE.Vector3();
    }

    _getGLContext() {
        return this.engine?.renderer?.renderer?.getContext?.() ?? null;
    }

    registerPreset(name, preset) {
        this._presets.set(name, { name, ...preset });
        return this;
    }

    getPreset(name) {
        return this._presets.get(name) ?? null;
    }

    listPresets() {
        return [...this._presets.keys()];
    }

    /**
     * Track an existing CustomMaterial so its system uniforms auto-update each frame.
     * @param {CustomMaterial} material
     * @param {string|null} [name=null]
     */
    register(material, name = null) {
        this._materials.add(material);
        const key = name ?? material.name;
        if (key) {
            this._named.set(key, material);
        }
        return material;
    }

    unregister(nameOrMaterial) {
        if (typeof nameOrMaterial === 'string') {
            const mat = this._named.get(nameOrMaterial);
            if (!mat) return false;
            this._named.delete(nameOrMaterial);
            this._materials.delete(mat);
            return true;
        }
        const deleted = this._materials.delete(nameOrMaterial);
        for (const [k, v] of this._named.entries()) {
            if (v === nameOrMaterial) this._named.delete(k);
        }
        return deleted;
    }

    get(name) {
        return this._named.get(name) ?? null;
    }

    getAll() {
        return [...this._materials];
    }

    validate(vertexShader, fragmentShader) {
        return validateGLSL(vertexShader, fragmentShader, this._getGLContext());
    }

    /**
     * Create and automatically track a new CustomMaterial.
     * @param {Object} options
     * @param {string|null} [registerName=null]
     * @returns {CustomMaterial}
     */
    createMaterial(options = {}, registerName = null) {
        const mat = new CustomMaterial({
            ...options,
            gl: options.gl ?? this._getGLContext()
        });
        this.register(mat, registerName ?? options.name ?? null);
        return mat;
    }

    /**
     * Instantiate a CustomMaterial from a registered or built-in LuBench preset name.
     * @param {string} presetName
     * @param {Object} [overrides={}]
     * @returns {CustomMaterial}
     */
    createFromPreset(presetName, overrides = {}) {
        const preset = this._presets.get(presetName);
        if (!preset) {
            throw new Error(`ShaderSystem.createFromPreset: Unknown preset "${presetName}".`);
        }
        return this.createMaterial({
            name: overrides.name ?? preset.name,
            vertexShader: overrides.vertexShader ?? preset.vertexShader,
            fragmentShader: overrides.fragmentShader ?? preset.fragmentShader,
            transparent: overrides.transparent ?? preset.transparent ?? false,
            side: overrides.side ?? THREE.FrontSide,
            uniforms: {
                ...(preset.uniforms ?? {}),
                ...(overrides.uniforms ?? {})
            }
        }, overrides.registerName ?? null);
    }

    /**
     * Create a tracked CustomMaterial from an exported LuBench shader asset or shader graph.
     * Accepts either raw GLSL ({ vertexShader, fragmentShader, uniforms }) or graph ({ graph: { nodes, edges }, uniforms }).
     * @param {Object} shaderAsset
     * @param {Object} [overrides={}]
     * @returns {CustomMaterial}
     */
    createFromLuBenchShader(shaderAsset, overrides = {}) {
        if (!shaderAsset || typeof shaderAsset !== 'object') {
            throw new TypeError('ShaderSystem.createFromLuBenchShader: shaderAsset must be an object.');
        }

        let vertexShader = shaderAsset.vertexShader ?? shaderAsset.vertex;
        let fragmentShader = shaderAsset.fragmentShader ?? shaderAsset.fragment;
        let transparent = shaderAsset.transparent ?? false;

        if ((!fragmentShader || overrides.preferGraph) && shaderAsset.graph) {
            const compiled = compileLuBenchShaderGraph(shaderAsset.graph);
            vertexShader = compiled.vertexShader;
            fragmentShader = compiled.fragmentShader;
            transparent = compiled.transparent;
        }

        return this.createMaterial({
            name: overrides.name ?? shaderAsset.name ?? shaderAsset.id ?? 'LuBenchShader',
            vertexShader,
            fragmentShader,
            transparent: overrides.transparent ?? transparent,
            side: overrides.side ?? THREE.DoubleSide,
            uniforms: {
                ...(shaderAsset.uniforms ?? {}),
                ...(overrides.uniforms ?? {})
            }
        }, overrides.registerName ?? shaderAsset.id ?? shaderAsset.name ?? null);
    }

    /**
     * Hot-reload a tracked CustomMaterial by name or reference.
     * Emits 'shader:reloaded' or 'shader:error' on engine.events.
     */
    hotReload(nameOrMaterial, patch = {}) {
        const mat = typeof nameOrMaterial === 'string'
            ? this._named.get(nameOrMaterial)
            : nameOrMaterial;

        if (!mat) {
            throw new Error(`ShaderSystem.hotReload: Material "${nameOrMaterial}" not found.`);
        }

        const result = mat.hotReload({
            ...patch,
            gl: patch.gl ?? this._getGLContext()
        });

        if (result.ok) {
            this.engine?.events?.emit('shader:reloaded', mat, result);
        } else {
            this.engine?.events?.emit('shader:error', mat, result.errors);
        }
        return result;
    }

    /**
     * Update standard uniforms (uTime, uDeltaTime, uResolution, uCameraPos) on all tracked materials.
     */
    update(elapsedTime, deltaTime, width = 1, height = 1, camera = null) {
        if (this._materials.size === 0) return;

        this._resolution.set(Math.max(width, 1), Math.max(height, 1));
        if (camera && typeof camera.getWorldPosition === 'function') {
            camera.getWorldPosition(this._cameraPos);
        } else if (camera?.position) {
            this._cameraPos.copy(camera.position);
        }

        for (const mat of this._materials) {
            mat.updateSystemUniforms(elapsedTime, deltaTime, this._resolution, this._cameraPos);
        }
    }

    dispose() {
        for (const mat of this._materials) {
            mat.dispose();
        }
        this._materials.clear();
        this._named.clear();
    }
}

export default ShaderSystem;

