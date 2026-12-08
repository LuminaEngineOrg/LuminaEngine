// lumina/graphics/CustomMaterial.js
// Enhanced THREE.ShaderMaterial wrapper with standard system uniforms,
// GLSL validation (static + WebGL compiler), and zero-downtime hot reload
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';

export const DEFAULT_VERTEX_SHADER = `varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec3 vViewPos;

void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vec4 mvPos = viewMatrix * worldPosition;
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
}`;

export const DEFAULT_FRAGMENT_SHADER = `uniform float uTime;
uniform vec3 uColorA;
varying vec2 vUv;

void main() {
    gl_FragColor = vec4(uColorA, 1.0);
}`;

function stripGlslComments(code) {
    return code
        .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
        .replace(/\/\/[^\n]*/g, '');
}

function checkBalancedDelimiters(code, stage, errors) {
    const clean = stripGlslComments(code);
    let braces = 0;
    let parens = 0;
    let line = 1;

    for (let i = 0; i < clean.length; i++) {
        const ch = clean[i];
        if (ch === '\n') line++;
        else if (ch === '{') braces++;
        else if (ch === '}') {
            braces--;
            if (braces < 0) {
                errors.push({ stage, line, message: 'Unexpected closing brace "}".' });
                braces = 0;
            }
        } else if (ch === '(') parens++;
        else if (ch === ')') {
            parens--;
            if (parens < 0) {
                errors.push({ stage, line, message: 'Unexpected closing parenthesis ")".' });
                parens = 0;
            }
        }
    }

    if (braces > 0) {
        errors.push({ stage, line, message: `Unclosed "{" (${braces} missing "}").` });
    }
    if (parens > 0) {
        errors.push({ stage, line, message: `Unclosed "(" (${parens} missing ")").` });
    }
}

function parseWebGLInfoLog(log, stage) {
    const results = [];
    if (!log) return results;
    const lines = log.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    for (const raw of lines) {
        const match = raw.match(/ERROR:\s*\d+:(\d+):\s*(.*)/i);
        if (match) {
            results.push({ stage, line: Number(match[1]), message: match[2].trim() });
        } else if (!/^WARNING:/i.test(raw)) {
            results.push({ stage, line: null, message: raw });
        }
    }
    return results;
}

/**
 * Validate GLSL vertex & fragment shaders statically (works in Node/headless)
 * and optionally via live WebGL compilation when `gl` context is provided.
 *
 * @param {string} vertexShader
 * @param {string} fragmentShader
 * @param {WebGLRenderingContext|WebGL2RenderingContext|null} [gl=null]
 * @returns {{ valid: boolean, errors: Array<{ stage: string, line: number|null, message: string }>, warnings: string[] }}
 */
export function validateGLSL(vertexShader, fragmentShader, gl = null) {
    const errors = [];
    const warnings = [];

    if (typeof vertexShader !== 'string' || vertexShader.trim().length === 0) {
        errors.push({ stage: 'vertex', line: 1, message: 'Vertex shader source is empty.' });
    } else {
        const cleanVert = stripGlslComments(vertexShader);
        if (!/\bvoid\s+main\s*\(/.test(cleanVert)) {
            errors.push({ stage: 'vertex', line: 1, message: 'Vertex shader is missing "void main()".' });
        }
        if (!/\bgl_Position\b/.test(cleanVert)) {
            errors.push({ stage: 'vertex', line: 1, message: 'Vertex shader does not assign "gl_Position".' });
        }
        checkBalancedDelimiters(vertexShader, 'vertex', errors);
    }

    if (typeof fragmentShader !== 'string' || fragmentShader.trim().length === 0) {
        errors.push({ stage: 'fragment', line: 1, message: 'Fragment shader source is empty.' });
    } else {
        const cleanFrag = stripGlslComments(fragmentShader);
        if (!/\bvoid\s+main\s*\(/.test(cleanFrag)) {
            errors.push({ stage: 'fragment', line: 1, message: 'Fragment shader is missing "void main()".' });
        }
        if (!/\bgl_FragColor\b/.test(cleanFrag) && !/\bout\s+vec4\b/.test(cleanFrag)) {
            warnings.push('Fragment shader does not write to gl_FragColor or an out vec4 target.');
        }
        checkBalancedDelimiters(fragmentShader, 'fragment', errors);
    }

    // Live WebGL compilation check if a real WebGL context is available
    if (errors.length === 0 && gl && typeof gl.createShader === 'function') {
        const threeVertPrefix = `precision highp float;
uniform mat4 modelMatrix;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat3 normalMatrix;
uniform vec3 cameraPosition;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
`;
        const threeFragPrefix = `precision highp float;
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
`;
        const hasVersion = (src) => /^\s*#version\s+/m.test(src);
        const vSrc = hasVersion(vertexShader) ? vertexShader : `${threeVertPrefix}\n${vertexShader}`;
        const fSrc = hasVersion(fragmentShader) ? fragmentShader : `${threeFragPrefix}\n${fragmentShader}`;

        const vShader = gl.createShader(gl.VERTEX_SHADER);
        const fShader = gl.createShader(gl.FRAGMENT_SHADER);
        let program = null;

        try {
            gl.shaderSource(vShader, vSrc);
            gl.compileShader(vShader);
            if (!gl.getShaderParameter(vShader, gl.COMPILE_STATUS)) {
                errors.push(...parseWebGLInfoLog(gl.getShaderInfoLog(vShader), 'vertex'));
            }

            gl.shaderSource(fShader, fSrc);
            gl.compileShader(fShader);
            if (!gl.getShaderParameter(fShader, gl.COMPILE_STATUS)) {
                errors.push(...parseWebGLInfoLog(gl.getShaderInfoLog(fShader), 'fragment'));
            }

            if (errors.length === 0) {
                program = gl.createProgram();
                gl.attachShader(program, vShader);
                gl.attachShader(program, fShader);
                gl.linkProgram(program);
                if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
                    errors.push(...parseWebGLInfoLog(gl.getProgramInfoLog(program), 'link'));
                }
            }
        } finally {
            if (program) gl.deleteProgram(program);
            if (vShader) gl.deleteShader(vShader);
            if (fShader) gl.deleteShader(fShader);
        }
    }

    return {
        valid: errors.length === 0,
        errors,
        warnings
    };
}

function normalizeUniformValue(raw) {
    if (raw && typeof raw === 'object' && 'value' in raw && Object.keys(raw).length === 1) {
        return raw.value;
    }
    if (raw && typeof raw === 'object' && 'type' in raw && 'value' in raw) {
        const t = String(raw.type).toLowerCase();
        if (t === 'color') return new THREE.Color(raw.value);
        if (t === 'vec2') {
            const v = raw.value;
            return Array.isArray(v) ? new THREE.Vector2(v[0] ?? 0, v[1] ?? 0) : new THREE.Vector2(v?.x ?? 0, v?.y ?? 0);
        }
        if (t === 'vec3') {
            const v = raw.value;
            return Array.isArray(v) ? new THREE.Vector3(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0) : new THREE.Vector3(v?.x ?? 0, v?.y ?? 0, v?.z ?? 0);
        }
        if (t === 'vec4') {
            const v = raw.value;
            return Array.isArray(v) ? new THREE.Vector4(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0, v[3] ?? 1) : new THREE.Vector4(v?.x ?? 0, v?.y ?? 0, v?.z ?? 0, v?.w ?? 1);
        }
        return raw.value;
    }
    if (typeof raw === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) {
        return new THREE.Color(raw);
    }
    return raw;
}

function buildInitialUniforms(userUniforms = {}) {
    const uniforms = {
        uTime: { value: 0 },
        uDeltaTime: { value: 0 },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uCameraPos: { value: new THREE.Vector3() }
    };

    const luBenchAliases = {
        colorA: 'uColorA',
        colorB: 'uColorB',
        speed: 'uSpeed',
        intensity: 'uIntensity'
    };

    for (const [key, raw] of Object.entries(userUniforms ?? {})) {
        if (raw === undefined) continue;
        const targetKey = luBenchAliases[key] ?? key;
        uniforms[targetKey] = { value: normalizeUniformValue(raw) };
    }

    if (!uniforms.uColorA) uniforms.uColorA = { value: new THREE.Color('#38bdf8') };
    return uniforms;
}

export class CustomMaterial extends THREE.ShaderMaterial {
    /**
     * @param {Object} [options]
     * @param {string} [options.name='CustomMaterial']
     * @param {string} [options.vertexShader]
     * @param {string} [options.fragmentShader]
     * @param {Record<string, any>} [options.uniforms]
     * @param {boolean} [options.transparent=false]
     * @param {number} [options.side=THREE.FrontSide]
     * @param {boolean} [options.wireframe=false]
     * @param {boolean} [options.depthWrite=true]
     * @param {boolean} [options.depthTest=true]
     * @param {number} [options.blending=THREE.NormalBlending]
     * @param {boolean} [options.validate=true]
     * @param {WebGLRenderingContext|null} [options.gl=null]
     */
    constructor(options = {}) {
        const vertexShader = options.vertexShader ?? DEFAULT_VERTEX_SHADER;
        const fragmentShader = options.fragmentShader ?? DEFAULT_FRAGMENT_SHADER;
        const uniforms = buildInitialUniforms(options.uniforms);

        super({
            vertexShader,
            fragmentShader,
            uniforms,
            transparent: options.transparent ?? false,
            side: options.side ?? THREE.FrontSide,
            wireframe: options.wireframe ?? false,
            depthWrite: options.depthWrite ?? true,
            depthTest: options.depthTest ?? true,
            blending: options.blending ?? THREE.NormalBlending
        });

        this.name = options.name ?? 'CustomMaterial';
        this.isCustomMaterial = true;
        this.shaderVersion = 1;
        this.lastValidation = { valid: true, errors: [], warnings: [] };

        if (options.validate !== false) {
            this.lastValidation = validateGLSL(vertexShader, fragmentShader, options.gl ?? null);
        }
    }

    /**
     * Update a uniform value safely (updates Color/Vector2/Vector3/Vector4 in-place when possible).
     * @param {string} name
     * @param {any} value
     */
    setUniform(name, value) {
        const entry = this.uniforms[name];
        const normalized = normalizeUniformValue(value);

        if (!entry) {
            this.uniforms[name] = { value: normalized };
            return this;
        }

        const current = entry.value;
        if (current instanceof THREE.Color) {
            if (normalized instanceof THREE.Color) current.copy(normalized);
            else current.set(normalized);
        } else if (current instanceof THREE.Vector2 && normalized instanceof THREE.Vector2) {
            current.copy(normalized);
        } else if (current instanceof THREE.Vector3 && normalized instanceof THREE.Vector3) {
            current.copy(normalized);
        } else if (current instanceof THREE.Vector4 && normalized instanceof THREE.Vector4) {
            current.copy(normalized);
        } else {
            entry.value = normalized;
        }
        return this;
    }

    getUniform(name) {
        return this.uniforms[name]?.value;
    }

    setUniforms(map = {}) {
        for (const [k, v] of Object.entries(map)) {
            this.setUniform(k, v);
        }
        return this;
    }

    /**
     * Update standard engine system uniforms (uTime, uDeltaTime, uResolution, uCameraPos).
     */
    updateSystemUniforms(time, deltaTime, resolution, cameraPos) {
        if (this.uniforms.uTime) this.uniforms.uTime.value = time;
        if (this.uniforms.uDeltaTime) this.uniforms.uDeltaTime.value = deltaTime;
        if (this.uniforms.uResolution && resolution) {
            this.uniforms.uResolution.value.set(resolution.x ?? resolution.width ?? 1, resolution.y ?? resolution.height ?? 1);
        }
        if (this.uniforms.uCameraPos && cameraPos) {
            this.uniforms.uCameraPos.value.copy(cameraPos);
        }
    }

    /**
     * Validate and hot-swap GLSL code (and optional uniforms) without destroying the material.
     * On validation failure, keeps the previous working shaders intact.
     *
     * @param {Object} patch
     * @param {string} [patch.vertexShader]
     * @param {string} [patch.fragmentShader]
     * @param {Record<string, any>} [patch.uniforms]
     * @param {boolean} [patch.transparent]
     * @param {boolean} [patch.validate=true]
     * @param {WebGLRenderingContext|null} [patch.gl=null]
     * @returns {{ ok: boolean, version: number, errors: Array<{stage: string, line: number|null, message: string}>, warnings: string[] }}
     */
    hotReload(patch = {}) {
        const nextVert = patch.vertexShader ?? this.vertexShader;
        const nextFrag = patch.fragmentShader ?? this.fragmentShader;

        if (patch.validate !== false) {
            const check = validateGLSL(nextVert, nextFrag, patch.gl ?? null);
            this.lastValidation = check;
            if (!check.valid) {
                return {
                    ok: false,
                    version: this.shaderVersion,
                    errors: check.errors,
                    warnings: check.warnings
                };
            }
        }

        const codeChanged = nextVert !== this.vertexShader || nextFrag !== this.fragmentShader;
        this.vertexShader = nextVert;
        this.fragmentShader = nextFrag;

        if (patch.transparent !== undefined) {
            this.transparent = Boolean(patch.transparent);
        }
        if (patch.uniforms) {
            this.setUniforms(patch.uniforms);
        }

        if (codeChanged) {
            this.shaderVersion++;
            this.needsUpdate = true;
        }

        return {
            ok: true,
            version: this.shaderVersion,
            errors: [],
            warnings: this.lastValidation.warnings ?? []
        };
    }
}

export default CustomMaterial;

