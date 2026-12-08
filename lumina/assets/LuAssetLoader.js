// lumina/assets/LuAssetLoader.js
// Loader for LuBench Asset Format (.luasset / .luasset.json / .luprefab.json / manifest.json)
// Automatically loads meshes, PBR maps (albedo, normal, roughness, metalness, AO, height, emissive),
// custom GLSL shaders with uniform descriptors, physics colliders, and mechanical joints.
// author: Nazaryan A.K.
// github: @Sl1dee36

import * as THREE from 'three';
import { GameObject } from '../core/GameObject.js';
import { BoxCollider, SphereCollider, CapsuleCollider, MeshCollider } from '../physics/Colliders.js';
import { RigidBody } from '../physics/RigidBody.js';
import { Joint } from '../physics/Joint.js';

const DEFAULT_VERTEX_SHADER = `varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewPos;

void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
}`;

const DEFAULT_FRAGMENT_SHADER = `uniform float uTime;
uniform vec3 uColorA;
varying vec2 vUv;

void main() {
    gl_FragColor = vec4(uColorA, 1.0);
}`;

/**
 * Resolve a relative asset path against a manifest URL/path.
 * @param {string|null} baseUrl
 * @param {string|null|undefined} relativePath
 * @returns {string|null}
 */
export function resolveAssetPath(baseUrl, relativePath) {
    if (!relativePath || typeof relativePath !== 'string') return null;
    if (
        relativePath.startsWith('data:') ||
        relativePath.startsWith('blob:') ||
        relativePath.startsWith('http://') ||
        relativePath.startsWith('https://') ||
        relativePath.startsWith('/')
    ) {
        return relativePath;
    }
    if (!baseUrl) return relativePath;

    if (/^https?:\/\//i.test(baseUrl)) {
        return new URL(relativePath, baseUrl).href;
    }

    const lastSlash = baseUrl.lastIndexOf('/');
    const dir = lastSlash >= 0 ? baseUrl.slice(0, lastSlash + 1) : '';
    return dir + relativePath.replace(/^\.\//, '');
}

/**
 * Build a THREE.BufferGeometry from LuBench evaluatedMesh / customMesh data.
 * @param {{ positions: number[]|Float32Array, normals?: number[]|Float32Array, uvs?: number[]|Float32Array, indices?: number[]|Uint32Array }} meshData
 * @returns {THREE.BufferGeometry}
 */
export function buildGeometryFromMeshData(meshData) {
    const geometry = new THREE.BufferGeometry();
    if (!meshData || !meshData.positions || meshData.positions.length === 0) {
        return geometry;
    }

    geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(meshData.positions, 3)
    );

    if (meshData.normals && meshData.normals.length > 0) {
        geometry.setAttribute(
            'normal',
            new THREE.Float32BufferAttribute(meshData.normals, 3)
        );
    }

    if (meshData.uvs && meshData.uvs.length > 0) {
        const uvAttr = new THREE.Float32BufferAttribute(meshData.uvs, 2);
        geometry.setAttribute('uv', uvAttr);
        geometry.setAttribute('uv2', uvAttr);
    }

    if (meshData.indices && meshData.indices.length > 0) {
        geometry.setIndex(Array.from(meshData.indices));
    }

    if (!meshData.normals || meshData.normals.length === 0) {
        geometry.computeVertexNormals();
    }

    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
}

function toVec2(v) {
    if (v instanceof THREE.Vector2) return v.clone();
    if (Array.isArray(v)) return new THREE.Vector2(v[0] ?? 0, v[1] ?? 0);
    if (v && typeof v === 'object') return new THREE.Vector2(v.x ?? 0, v.y ?? 0);
    return new THREE.Vector2();
}

function toVec3(v) {
    if (v instanceof THREE.Vector3) return v.clone();
    if (Array.isArray(v)) return new THREE.Vector3(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0);
    if (v && typeof v === 'object') return new THREE.Vector3(v.x ?? 0, v.y ?? 0, v.z ?? 0);
    return new THREE.Vector3();
}

function toVec4(v) {
    if (v instanceof THREE.Vector4) return v.clone();
    if (Array.isArray(v)) return new THREE.Vector4(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0, v[3] ?? 1);
    if (v && typeof v === 'object') return new THREE.Vector4(v.x ?? 0, v.y ?? 0, v.z ?? 0, v.w ?? 1);
    return new THREE.Vector4(0, 0, 0, 1);
}

/**
 * Parse shader uniform definitions (both LuBench flat presets and typed uniform descriptors)
 * into a Three.js ShaderMaterial uniforms dictionary.
 *
 * Supported typed descriptors:
 *   { type: 'float'|'int'|'bool'|'number'|'vec2'|'vec3'|'vec4'|'color'|'texture'|'sampler2D', value }
 *
 * Supported LuBench shorthand keys:
 *   colorA -> uColorA (THREE.Color)
 *   colorB -> uColorB (THREE.Color)
 *   speed -> uSpeed (number)
 *   intensity -> uIntensity (number)
 *
 * @param {Record<string, any>} uniformSpec
 * @param {import('./AssetManager.js').AssetManager|null} assetManager
 * @param {string|null} baseUrl
 * @returns {Promise<Record<string, { value: any }>>}
 */
export async function parseShaderUniforms(uniformSpec = {}, assetManager = null, baseUrl = null) {
    const uniforms = {
        uTime: { value: 0 },
        uDeltaTime: { value: 0 },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uCameraPos: { value: new THREE.Vector3() }
    };

    const luBenchShorthand = {
        colorA: { name: 'uColorA', type: 'color' },
        colorB: { name: 'uColorB', type: 'color' },
        speed: { name: 'uSpeed', type: 'float' },
        intensity: { name: 'uIntensity', type: 'float' }
    };

    for (const [key, raw] of Object.entries(uniformSpec ?? {})) {
        if (raw === undefined) continue;

        // Typed descriptor: { type, value }
        if (raw && typeof raw === 'object' && !Array.isArray(raw) && 'type' in raw && 'value' in raw) {
            const type = String(raw.type).toLowerCase();
            let parsed = raw.value;
            if (type === 'color') {
                parsed = new THREE.Color(raw.value);
            } else if (type === 'vec2') {
                parsed = toVec2(raw.value);
            } else if (type === 'vec3') {
                parsed = toVec3(raw.value);
            } else if (type === 'vec4') {
                parsed = toVec4(raw.value);
            } else if ((type === 'texture' || type === 'sampler2d') && typeof raw.value === 'string' && assetManager) {
                const resolved = resolveAssetPath(baseUrl, raw.value);
                parsed = resolved ? await assetManager.loadTexture(resolved) : null;
            }
            uniforms[key] = { value: parsed };
            continue;
        }

        // Pre-wrapped { value }
        if (raw && typeof raw === 'object' && !Array.isArray(raw) && 'value' in raw && Object.keys(raw).length === 1) {
            uniforms[key] = { value: raw.value };
            continue;
        }

        // LuBench flat preset shorthand (colorA, colorB, speed, intensity)
        const mapped = luBenchShorthand[key];
        if (mapped) {
            const parsed = mapped.type === 'color' ? new THREE.Color(raw) : raw;
            uniforms[mapped.name] = { value: parsed };
            continue;
        }

        // Generic primitive / color string / array fallback
        if (typeof raw === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) {
            uniforms[key] = { value: new THREE.Color(raw) };
        } else if (Array.isArray(raw)) {
            if (raw.length === 2) uniforms[key] = { value: toVec2(raw) };
            else if (raw.length === 3) uniforms[key] = { value: toVec3(raw) };
            else if (raw.length === 4) uniforms[key] = { value: toVec4(raw) };
            else uniforms[key] = { value: raw };
        } else {
            uniforms[key] = { value: raw };
        }
    }

    return uniforms;
}

/**
 * Load a set of PBR texture maps (albedo, normal, roughness, metalness, ao, height, emissive).
 * @param {Record<string, string|THREE.Texture|null|undefined>} mapSpecs
 * @param {import('./AssetManager.js').AssetManager|null} assetManager
 * @param {string|null} baseUrl
 * @returns {Promise<Record<string, THREE.Texture>>}
 */
export async function loadPBRTextureSet(mapSpecs = {}, assetManager = null, baseUrl = null) {
    const loaded = {};
    if (!mapSpecs || typeof mapSpecs !== 'object') return loaded;

    const slots = [
        { key: 'albedo', aliases: ['albedo', 'map', 'baseColor', 'diffuse'], srgb: true },
        { key: 'normal', aliases: ['normal', 'normalMap'], srgb: false },
        { key: 'roughness', aliases: ['roughness', 'roughnessMap'], srgb: false },
        { key: 'metalness', aliases: ['metalness', 'metalnessMap', 'metallic'], srgb: false },
        { key: 'ao', aliases: ['ao', 'aoMap', 'occlusion'], srgb: false },
        { key: 'height', aliases: ['height', 'bump', 'bumpMap', 'displacement'], srgb: false },
        { key: 'emissive', aliases: ['emissive', 'emissiveMap'], srgb: true }
    ];

    const jobs = [];
    for (const slot of slots) {
        let source = null;
        for (const alias of slot.aliases) {
            if (mapSpecs[alias]) {
                source = mapSpecs[alias];
                break;
            }
        }
        if (!source) continue;

        if (source.isTexture) {
            if (slot.srgb) source.colorSpace = THREE.SRGBColorSpace;
            loaded[slot.key] = source;
            continue;
        }

        if (typeof source === 'string' && assetManager) {
            const url = resolveAssetPath(baseUrl, source);
            if (url) {
                jobs.push(
                    assetManager
                        .loadTexture(url, {
                            colorSpace: slot.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
                        })
                        .then((tex) => {
                            if (tex) loaded[slot.key] = tex;
                        })
                );
            }
        }
    }

    await Promise.all(jobs);
    return loaded;
}

/**
 * Create a Three.js MeshStandardMaterial from a material spec + loaded PBR maps.
 */
export function createPBRMaterial(materialSpec = {}, pbrMaps = {}) {
    const opacity = materialSpec.opacity ?? 1;
    const matParams = {
        color: new THREE.Color(materialSpec.color ?? '#ffffff'),
        roughness: materialSpec.roughness ?? 0.5,
        metalness: materialSpec.metalness ?? 0.0,
        emissive: new THREE.Color(materialSpec.emissive ?? '#000000'),
        emissiveIntensity: materialSpec.emissiveIntensity ?? 0,
        opacity,
        transparent: materialSpec.transparent ?? opacity < 1,
        wireframe: materialSpec.wireframe ?? false,
        flatShading: materialSpec.flatShading ?? false,
        side: materialSpec.doubleSide === false ? THREE.FrontSide : THREE.DoubleSide
    };

    if (pbrMaps.albedo) matParams.map = pbrMaps.albedo;
    if (pbrMaps.normal) matParams.normalMap = pbrMaps.normal;
    if (pbrMaps.roughness) matParams.roughnessMap = pbrMaps.roughness;
    if (pbrMaps.metalness) {
        matParams.metalnessMap = pbrMaps.metalness;
        if (matParams.metalness === 0) matParams.metalness = 1;
    }
    if (pbrMaps.ao) {
        matParams.aoMap = pbrMaps.ao;
        matParams.aoMapIntensity = materialSpec.aoMapIntensity ?? 0.85;
    }
    if (pbrMaps.height) {
        matParams.bumpMap = pbrMaps.height;
        matParams.bumpScale = materialSpec.bumpScale ?? 0.035;
    }
    if (pbrMaps.emissive) {
        matParams.emissiveMap = pbrMaps.emissive;
        if ((materialSpec.emissive ?? '#000000') === '#000000') {
            matParams.emissive = new THREE.Color('#ffffff');
        }
        if ((matParams.emissiveIntensity ?? 0) <= 0) {
            matParams.emissiveIntensity = 1.0;
        }
    }

    const material = new THREE.MeshStandardMaterial(matParams);
    material.name = materialSpec.name ?? 'LuAssetPBRMaterial';
    return material;
}

/**
 * Create a Three.js ShaderMaterial from a shader spec (inline GLSL or external URLs).
 */
export async function createLuShaderMaterial(shaderSpec, assetManager = null, baseUrl = null) {
    let vertexShader = shaderSpec.vertexShader ?? shaderSpec.vertex ?? null;
    let fragmentShader = shaderSpec.fragmentShader ?? shaderSpec.fragment ?? null;

    if (assetManager) {
        const vertUrl = shaderSpec.vertexShaderUrl ?? (typeof vertexShader === 'string' && !vertexShader.includes('void main') && /\.(vert|glsl|vs)$/i.test(vertexShader) ? vertexShader : null);
        const fragUrl = shaderSpec.fragmentShaderUrl ?? (typeof fragmentShader === 'string' && !fragmentShader.includes('void main') && /\.(frag|glsl|fs)$/i.test(fragmentShader) ? fragmentShader : null);

        if (vertUrl) {
            const resolved = resolveAssetPath(baseUrl, vertUrl);
            if (resolved) vertexShader = await assetManager.loadText(resolved);
        }
        if (fragUrl) {
            const resolved = resolveAssetPath(baseUrl, fragUrl);
            if (resolved) fragmentShader = await assetManager.loadText(resolved);
        }
    }

    const uniforms = await parseShaderUniforms(shaderSpec.uniforms, assetManager, baseUrl);
    const material = new THREE.ShaderMaterial({
        vertexShader: vertexShader || DEFAULT_VERTEX_SHADER,
        fragmentShader: fragmentShader || DEFAULT_FRAGMENT_SHADER,
        uniforms,
        transparent: shaderSpec.transparent ?? true,
        side: shaderSpec.doubleSide === false ? THREE.FrontSide : THREE.DoubleSide,
        wireframe: shaderSpec.wireframe ?? false
    });
    material.name = shaderSpec.name ?? shaderSpec.id ?? 'LuAssetShaderMaterial';
    material.userData.luShaderId = shaderSpec.id ?? null;
    material.userData.luShaderSpec = shaderSpec;
    return material;
}

/**
 * Parsed LuBench asset bundle (.luasset / .luprefab / manifest.json).
 * Reusable template that can be instantiated multiple times into any Engine or Scene.
 */
export class LuAssetBundle {
    constructor(data) {
        this.name = data.name ?? 'LuAsset';
        this.format = data.format ?? 'luasset';
        this.version = data.version ?? '2.0';
        this.metadata = data.metadata ?? {};
        this.lodConfig = data.lodConfig ?? { enabled: false };
        this.baseUrl = data.baseUrl ?? null;
        this.manifest = data.manifest ?? null;

        /** @type {Map<string, { id: string, name: string, maps: Record<string, THREE.Texture> }>} */
        this.textures = data.textures ?? new Map();
        /** @type {Map<string, THREE.Material>} */
        this.materials = data.materials ?? new Map();
        /** @type {Map<string, { spec: Object, material: THREE.ShaderMaterial }>} */
        this.shaders = data.shaders ?? new Map();
        /** @type {Map<string, THREE.BufferGeometry>} */
        this.geometries = data.geometries ?? new Map();
        /** @type {Array<Object>} */
        this.objects = data.objects ?? [];
    }

    /**
     * Instantiate this bundle into live Lumina GameObjects (with meshes/LODs, PBR/shader materials,
     * colliders, RigidBodies, and wired mechanical Joints).
     *
     * @param {Object} [options]
     * @param {import('../core/Engine.js').Engine | import('../core/Scene.js').Scene | null} [options.target=null]
     * @param {boolean} [options.attachPhysics=true]
     * @param {boolean} [options.attachJoints=true]
     * @param {boolean} [options.cloneMaterials=false]
     * @param {boolean} [options.castShadow=true]
     * @param {boolean} [options.receiveShadow=true]
     * @returns {{ gameObjects: GameObject[], byId: Map<string, GameObject> }}
     */
    instantiate(options = {}) {
        const target = options.target ?? null;
        const attachPhysics = options.attachPhysics ?? true;
        const attachJoints = options.attachJoints ?? true;
        const cloneMaterials = options.cloneMaterials ?? false;
        const castShadow = options.castShadow ?? true;
        const receiveShadow = options.receiveShadow ?? true;

        const gameObjects = [];
        const byId = new Map();

        for (const item of this.objects) {
            if (item.visible === false) continue;

            const primaryTag = Array.isArray(item.tags) && item.tags.length > 0 ? item.tags[0] : 'default';
            const go = new GameObject(item.name ?? 'LuAssetObject', primaryTag);
            go.userData = {
                luAssetId: item.id,
                tags: [...(item.tags ?? [])],
                customProps: { ...(item.customProps ?? {}) }
            };

            const material = cloneMaterials && item.material?.clone
                ? item.material.clone()
                : item.material;

            if (item.externalScene) {
                const clonedRoot = item.externalScene.clone(true);
                clonedRoot.traverse((child) => {
                    if (child.isMesh) {
                        if (material) child.material = material;
                        child.castShadow = castShadow;
                        child.receiveShadow = receiveShadow;
                    }
                });
                go.transform.add(clonedRoot);
            } else if (item.lods && item.lods.length > 1) {
                const lod = new THREE.LOD();
                for (const lvl of item.lods) {
                    const mesh = new THREE.Mesh(lvl.geometry, material);
                    mesh.name = `${go.name}_LOD${lvl.level}`;
                    mesh.castShadow = castShadow;
                    mesh.receiveShadow = receiveShadow;
                    lod.addLevel(mesh, lvl.distance ?? 0);
                }
                go.transform.add(lod);
            } else if (item.geometry) {
                const mesh = new THREE.Mesh(item.geometry, material);
                mesh.name = go.name;
                mesh.castShadow = castShadow;
                mesh.receiveShadow = receiveShadow;
                go.transform.add(mesh);
            }

            if (item.position) {
                go.transform.position.set(
                    item.position.x ?? 0,
                    item.position.y ?? 0,
                    item.position.z ?? 0
                );
            }
            if (item.rotation) {
                const toRad = item.rotationInRadians ? (v) => v : THREE.MathUtils.degToRad;
                go.transform.rotation.set(
                    toRad(item.rotation.x ?? 0),
                    toRad(item.rotation.y ?? 0),
                    toRad(item.rotation.z ?? 0)
                );
            }
            if (item.scale) {
                go.transform.scale.set(
                    item.scale.x ?? 1,
                    item.scale.y ?? 1,
                    item.scale.z ?? 1
                );
            }

            // Attach physics components (skip RigidBody when driven by a Joint to avoid fighting)
            const hasJoint = item.joint && item.joint.type && item.joint.type !== 'none';
            if (attachPhysics && item.physics && item.physics.colliderType && item.physics.colliderType !== 'none' && !hasJoint) {
                const phys = item.physics;
                const scale = item.scale ?? { x: 1, y: 1, z: 1 };
                const offset = phys.offset
                    ? new THREE.Vector3(phys.offset.x ?? 0, phys.offset.y ?? 0, phys.offset.z ?? 0)
                    : new THREE.Vector3();
                const bounds = phys.bounds;

                let collider = null;
                if (phys.colliderType === 'sphere') {
                    const baseR = bounds?.boundingSphereRadius ?? 0.5;
                    const maxScale = Math.max(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z));
                    collider = go.addComponent(SphereCollider, baseR * maxScale, offset);
                } else if (phys.colliderType === 'capsule') {
                    const capR = (phys.capsule?.radius ?? bounds?.capsuleRadius ?? 0.4) * Math.max(Math.abs(scale.x), Math.abs(scale.z));
                    const capH = (phys.capsule?.height ?? bounds?.capsuleHeight ?? 1.8) * Math.abs(scale.y);
                    collider = go.addComponent(CapsuleCollider, capR, capH, offset);
                } else if ((phys.colliderType === 'mesh' || phys.colliderType === 'convex_hull') && item.geometry && phys.rigidBody?.bodyType === 'static') {
                    collider = go.addComponent(MeshCollider, item.geometry, { offset });
                } else {
                    const size = bounds?.size
                        ? new THREE.Vector3(
                            bounds.size.x * Math.abs(scale.x),
                            bounds.size.y * Math.abs(scale.y),
                            bounds.size.z * Math.abs(scale.z)
                        )
                        : new THREE.Vector3(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z));
                    collider = go.addComponent(BoxCollider, size, offset);
                }

                if (collider) {
                    collider.isTrigger = Boolean(phys.isTrigger);
                }
                if (phys.rigidBody) {
                    go.addComponent(RigidBody, { ...phys.rigidBody });
                }
            }

            byId.set(item.id, go);
            gameObjects.push(go);
        }

        // Wire mechanical Joints after all GameObjects exist
        if (attachJoints) {
            for (const item of this.objects) {
                if (item.visible === false || !item.joint || !item.joint.type || item.joint.type === 'none') {
                    continue;
                }
                const go = byId.get(item.id);
                if (!go) continue;
                const j = item.joint;
                go.addComponent(Joint, {
                    type: j.type,
                    parent: j.parentId ? (byId.get(j.parentId) ?? null) : null,
                    anchor: j.anchor ? toVec3(j.anchor) : new THREE.Vector3(),
                    axis: j.axis ? toVec3(j.axis) : new THREE.Vector3(0, 1, 0),
                    steerAxis: j.steerAxis ? toVec3(j.steerAxis) : new THREE.Vector3(0, 1, 0),
                    minLimit: j.minLimit ?? -60,
                    maxLimit: j.maxLimit ?? 60,
                    value: j.value ?? 0,
                    spinSpeed: j.spinSpeed ?? 0,
                    steerAngle: j.steerAngle ?? 0,
                    linkRatio: j.linkRatio ?? 1
                });
            }
        }

        if (target && typeof target.addGameObject === 'function') {
            for (const go of gameObjects) {
                target.addGameObject(go);
            }
        }

        return { gameObjects, byId };
    }

    dispose() {
        for (const geo of this.geometries.values()) {
            geo.dispose?.();
        }
        for (const mat of this.materials.values()) {
            mat.dispose?.();
        }
        for (const sh of this.shaders.values()) {
            sh.material?.dispose?.();
        }
        this.geometries.clear();
        this.materials.clear();
        this.shaders.clear();
        this.textures.clear();
        this.objects.length = 0;
    }
}

/**
 * Parse a LuBench manifest object (supporting both LuBench .luasset.json / .luprefab.json
 * and package manifest.json pointing to external mesh/textures/shaders).
 *
 * @param {Object} manifest
 * @param {import('./AssetManager.js').AssetManager|null} [assetManager=null]
 * @param {string|null} [baseUrl=null]
 * @returns {Promise<LuAssetBundle>}
 */
export async function parseLuAssetManifest(manifest, assetManager = null, baseUrl = null) {
    if (!manifest || typeof manifest !== 'object') {
        throw new TypeError('parseLuAssetManifest: manifest must be an object.');
    }

    const texturesMap = new Map();
    const shadersMap = new Map();
    const materialsMap = new Map();
    const geometriesMap = new Map();
    const parsedObjects = [];

    // 1. Load texture entries (array format from LuBench OR single map dictionary from package manifest.json)
    if (Array.isArray(manifest.textures)) {
        for (const texEntry of manifest.textures) {
            const maps = await loadPBRTextureSet(texEntry.maps ?? texEntry, assetManager, baseUrl);
            const id = texEntry.id ?? texEntry.name ?? `tex_${texturesMap.size}`;
            texturesMap.set(id, { id, name: texEntry.name ?? id, maps });
        }
    } else if (manifest.textures && typeof manifest.textures === 'object') {
        const maps = await loadPBRTextureSet(manifest.textures, assetManager, baseUrl);
        texturesMap.set('default', { id: 'default', name: 'default', maps });
    }

    // 2. Load shader entries (array format from LuBench OR single `shader` object in package manifest.json)
    if (Array.isArray(manifest.shaders)) {
        for (const shSpec of manifest.shaders) {
            const material = await createLuShaderMaterial(shSpec, assetManager, baseUrl);
            const id = shSpec.id ?? shSpec.name ?? `shader_${shadersMap.size}`;
            shadersMap.set(id, { spec: shSpec, material });
        }
    }
    if (manifest.shader && typeof manifest.shader === 'object') {
        const material = await createLuShaderMaterial(manifest.shader, assetManager, baseUrl);
        const id = manifest.shader.id ?? manifest.shader.name ?? 'default';
        shadersMap.set(id, { spec: manifest.shader, material });
    }

    // 3. Parse objects
    if (Array.isArray(manifest.objects) && manifest.objects.length > 0) {
        // Multi-object LuBench .luasset.json / .luprefab.json format
        for (let idx = 0; idx < manifest.objects.length; idx++) {
            const rawObj = manifest.objects[idx];
            const objId = rawObj.id ?? `obj_${idx}`;

            let geometry = null;
            let lods = null;
            let externalScene = null;

            if (rawObj.mesh && typeof rawObj.mesh === 'string' && assetManager) {
                const resolvedMeshUrl = resolveAssetPath(baseUrl, rawObj.mesh);
                if (resolvedMeshUrl) {
                    const gltf = await assetManager.loadModel(resolvedMeshUrl);
                    externalScene = gltf?.scene ?? gltf ?? null;
                }
            } else {
                const meshSource = rawObj.evaluatedMesh ?? rawObj.customMesh ?? null;
                if (meshSource) {
                    geometry = buildGeometryFromMeshData(meshSource);
                    geometriesMap.set(objId, geometry);
                }

                if (Array.isArray(rawObj.lods) && rawObj.lods.length > 0) {
                    lods = rawObj.lods.map((lvl, lIdx) => {
                        const lvlGeo = lIdx === 0 && geometry
                            ? geometry
                            : buildGeometryFromMeshData(lvl.mesh);
                        geometriesMap.set(`${objId}_lod${lvl.level ?? lIdx}`, lvlGeo);
                        return {
                            level: lvl.level ?? lIdx,
                            distance: lvl.distance ?? 0,
                            triangles: lvl.triangles ?? 0,
                            geometry: lvlGeo
                        };
                    });
                }
            }

            let material = null;
            const matSpec = rawObj.material ?? {};
            if (matSpec.shaderId && shadersMap.has(matSpec.shaderId)) {
                material = shadersMap.get(matSpec.shaderId).material;
            } else {
                const texEntry = matSpec.textureId
                    ? texturesMap.get(matSpec.textureId)
                    : texturesMap.get('default');
                material = createPBRMaterial(matSpec, texEntry?.maps ?? {});
                materialsMap.set(objId, material);
            }

            parsedObjects.push({
                id: objId,
                name: rawObj.name ?? objId,
                visible: rawObj.visible !== false,
                position: rawObj.position ?? { x: 0, y: 0, z: 0 },
                rotation: rawObj.rotation ?? { x: 0, y: 0, z: 0 },
                rotationInRadians: Boolean(rawObj.rotationInRadians),
                scale: rawObj.scale ?? { x: 1, y: 1, z: 1 },
                geometry,
                lods,
                externalScene,
                material,
                physics: rawObj.physics ?? null,
                joint: rawObj.joint ?? null,
                tags: rawObj.tags ?? [],
                customProps: rawObj.customProps ?? {}
            });
        }
    } else {
        // Single-asset package manifest.json format ({ name, mesh/model, textures, material, shader, physics })
        const objId = manifest.id ?? manifest.name ?? 'root';
        let geometry = null;
        let externalScene = null;

        const meshRef = manifest.mesh ?? manifest.model ?? null;
        if (typeof meshRef === 'string' && assetManager) {
            const resolvedMeshUrl = resolveAssetPath(baseUrl, meshRef);
            if (resolvedMeshUrl) {
                const gltf = await assetManager.loadModel(resolvedMeshUrl);
                externalScene = gltf?.scene ?? gltf ?? null;
            }
        } else if (meshRef && typeof meshRef === 'object' && meshRef.positions) {
            geometry = buildGeometryFromMeshData(meshRef);
            geometriesMap.set(objId, geometry);
        }

        let material = null;
        if (shadersMap.has('default')) {
            material = shadersMap.get('default').material;
        } else if (shadersMap.size > 0 && manifest.material?.shaderId && shadersMap.has(manifest.material.shaderId)) {
            material = shadersMap.get(manifest.material.shaderId).material;
        } else if (manifest.material || texturesMap.has('default')) {
            material = createPBRMaterial(manifest.material ?? {}, texturesMap.get('default')?.maps ?? {});
            materialsMap.set(objId, material);
        }

        parsedObjects.push({
            id: objId,
            name: manifest.name ?? objId,
            visible: true,
            position: manifest.position ?? { x: 0, y: 0, z: 0 },
            rotation: manifest.rotation ?? { x: 0, y: 0, z: 0 },
            rotationInRadians: Boolean(manifest.rotationInRadians),
            scale: manifest.scale ?? { x: 1, y: 1, z: 1 },
            geometry,
            lods: null,
            externalScene,
            material,
            physics: manifest.physics ?? null,
            joint: manifest.joint ?? null,
            tags: manifest.metadata?.tags ?? manifest.tags ?? [],
            customProps: manifest.customProps ?? {}
        });
    }

    return new LuAssetBundle({
        name: manifest.name ?? 'LuAsset',
        format: manifest.format ?? 'luasset',
        version: manifest.version ?? '2.0',
        metadata: manifest.metadata ?? {},
        lodConfig: manifest.lodConfig ?? { enabled: false },
        baseUrl,
        manifest,
        textures: texturesMap,
        materials: materialsMap,
        shaders: shadersMap,
        geometries: geometriesMap,
        objects: parsedObjects
    });
}

