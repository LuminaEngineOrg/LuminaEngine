// scripts/build.mjs
// Cross-platform release builder for LuminaEngine:
// 1. Bundles ESM, minified ESM, and standalone all-in-one browser bundle via esbuild -> dist/
// 2. Packages LuminaEngine-v<ver>-dist.zip, LuminaEngine-v<ver>-sdk.zip, npm tarball (.tgz), and SHA256SUMS.txt -> release/

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const RELEASE_DIR = path.join(ROOT, 'release');

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const version = pkg.version;

// --- Minimal zero-dependency ZIP writer (RFC 1951 deflate via node:zlib) ---

const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        t[n] = c >>> 0;
    }
    return t;
})();

function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
        c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
}

function collectFiles(absPath, zipPrefix, out) {
    const stat = fs.statSync(absPath);
    if (stat.isDirectory()) {
        for (const entry of fs.readdirSync(absPath)) {
            collectFiles(path.join(absPath, entry), `${zipPrefix}/${entry}`, out);
        }
    } else if (stat.isFile()) {
        out.push({ absPath, zipPath: zipPrefix.replace(/^\/+/, '').replace(/\\/g, '/') });
    }
}

function createZip(outputZipPath, entries) {
    const files = [];
    for (const [srcRel, zipPrefix] of entries) {
        const full = path.join(ROOT, srcRel);
        if (fs.existsSync(full)) {
            collectFiles(full, zipPrefix, files);
        }
    }

    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const { absPath, zipPath } of files) {
        const raw = fs.readFileSync(absPath);
        const compressed = zlib.deflateRawSync(raw, { level: 9 });
        const crc = crc32(raw);
        const nameBuf = Buffer.from(zipPath, 'utf8');

        // Local file header (30 bytes + name)
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4); // version needed
        local.writeUInt16LE(0x0800, 6); // UTF-8 flag
        local.writeUInt16LE(8, 8); // deflate
        local.writeUInt16LE(0, 10); // mod time
        local.writeUInt16LE(0, 12); // mod date
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(compressed.length, 18);
        local.writeUInt32LE(raw.length, 22);
        local.writeUInt16LE(nameBuf.length, 26);
        local.writeUInt16LE(0, 28);

        localParts.push(local, nameBuf, compressed);

        // Central directory header (46 bytes + name)
        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt16LE(0x0800, 8);
        central.writeUInt16LE(8, 10);
        central.writeUInt16LE(0, 12);
        central.writeUInt16LE(0, 14);
        central.writeUInt32LE(crc, 16);
        central.writeUInt32LE(compressed.length, 20);
        central.writeUInt32LE(raw.length, 24);
        central.writeUInt16LE(nameBuf.length, 28);
        central.writeUInt16LE(0, 30);
        central.writeUInt16LE(0, 32);
        central.writeUInt16LE(0, 34);
        central.writeUInt16LE(0, 36);
        central.writeUInt32LE(0, 38);
        central.writeUInt32LE(offset, 42);

        centralParts.push(central, nameBuf);
        offset += local.length + nameBuf.length + compressed.length;
    }

    const centralDir = Buffer.concat(centralParts);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(files.length, 8);
    eocd.writeUInt16LE(files.length, 10);
    eocd.writeUInt32LE(centralDir.length, 12);
    eocd.writeUInt32LE(offset, 16);
    eocd.writeUInt16LE(0, 20);

    fs.writeFileSync(outputZipPath, Buffer.concat([...localParts, centralDir, eocd]));
}

function sha256File(filePath) {
    const hash = crypto.createHash('sha256');
    hash.update(fs.readFileSync(filePath));
    return hash.digest('hex');
}

async function main() {
    const packageRelease = process.argv.includes('--release');

    fs.rmSync(DIST_DIR, { recursive: true, force: true });
    fs.mkdirSync(DIST_DIR, { recursive: true });

    const banner = {
        js: `/*! LuminaEngine v${version} | (c) Nazaryan A.K. (@SL1dee36) | https://github.com/LuminaEngineOrg/LuminaEngine */`
    };
    const entry = path.join(ROOT, 'lumina', 'index.js');

    console.log(`[LuminaEngine] Building v${version} bundles -> dist/`);

    // 1. ESM bundle (peer dependency: three)
    await esbuild.build({
        entryPoints: [entry],
        outfile: path.join(DIST_DIR, 'lumina-engine.esm.js'),
        bundle: true,
        format: 'esm',
        platform: 'browser',
        target: ['es2022'],
        sourcemap: true,
        external: ['three', 'three/*'],
        banner
    });

    // 2. Minified production ESM bundle (peer dependency: three)
    await esbuild.build({
        entryPoints: [entry],
        outfile: path.join(DIST_DIR, 'lumina-engine.esm.min.js'),
        bundle: true,
        minify: true,
        format: 'esm',
        platform: 'browser',
        target: ['es2022'],
        sourcemap: true,
        external: ['three', 'three/*'],
        banner
    });

    // 3. Standalone all-in-one browser ESM bundle (includes Three.js)
    await esbuild.build({
        entryPoints: [entry],
        outfile: path.join(DIST_DIR, 'lumina-engine.standalone.min.js'),
        bundle: true,
        minify: true,
        format: 'esm',
        platform: 'browser',
        target: ['es2022'],
        banner
    });

    for (const f of fs.readdirSync(DIST_DIR)) {
        const kb = (fs.statSync(path.join(DIST_DIR, f)).size / 1024).toFixed(1);
        console.log(`  dist/${f} (${kb} KB)`);
    }

    if (!packageRelease) {
        return;
    }

    fs.rmSync(RELEASE_DIR, { recursive: true, force: true });
    fs.mkdirSync(RELEASE_DIR, { recursive: true });

    console.log(`[LuminaEngine] Packaging v${version} release artifacts -> release/`);

    // Dist ZIP (ready-to-use built bundles + docs)
    const distZip = path.join(RELEASE_DIR, `LuminaEngine-v${version}-dist.zip`);
    createZip(distZip, [
        ['dist', `LuminaEngine-v${version}/dist`],
        ['README.md', `LuminaEngine-v${version}/README.md`],
        ['doc_ru.md', `LuminaEngine-v${version}/doc_ru.md`]
    ]);

    // Full SDK ZIP (source ESM + .d.ts + built dist + interactive docs)
    const sdkZip = path.join(RELEASE_DIR, `LuminaEngine-v${version}-sdk.zip`);
    createZip(sdkZip, [
        ['lumina', `LuminaEngine-v${version}-sdk/lumina`],
        ['dist', `LuminaEngine-v${version}-sdk/dist`],
        ['docs', `LuminaEngine-v${version}-sdk/docs`],
        ['package.json', `LuminaEngine-v${version}-sdk/package.json`],
        ['README.md', `LuminaEngine-v${version}-sdk/README.md`],
        ['doc_ru.md', `LuminaEngine-v${version}-sdk/doc_ru.md`],
        ['ROADMAP.md', `LuminaEngine-v${version}-sdk/ROADMAP.md`]
    ]);

    // npm pack tarball directly into release/
    execSync(`npm pack --pack-destination "${RELEASE_DIR}"`, { cwd: ROOT, stdio: 'pipe' });

    // Also copy direct minified bundles into release/ for one-click download
    fs.copyFileSync(
        path.join(DIST_DIR, 'lumina-engine.esm.min.js'),
        path.join(RELEASE_DIR, `lumina-engine-v${version}.esm.min.js`)
    );
    fs.copyFileSync(
        path.join(DIST_DIR, 'lumina-engine.standalone.min.js'),
        path.join(RELEASE_DIR, `lumina-engine-v${version}.standalone.min.js`)
    );

    // Generate SHA256SUMS.txt
    const artifacts = fs.readdirSync(RELEASE_DIR).filter(f => f !== 'SHA256SUMS.txt').sort();
    const checksumLines = artifacts.map(file => `${sha256File(path.join(RELEASE_DIR, file))}  ${file}`);
    fs.writeFileSync(path.join(RELEASE_DIR, 'SHA256SUMS.txt'), checksumLines.join('\n') + '\n', 'utf8');

    for (const f of [...artifacts, 'SHA256SUMS.txt']) {
        const kb = (fs.statSync(path.join(RELEASE_DIR, f)).size / 1024).toFixed(1);
        console.log(`  release/${f} (${kb} KB)`);
    }
}

main().catch((err) => {
    console.error('[LuminaEngine build error]', err);
    process.exit(1);
});
