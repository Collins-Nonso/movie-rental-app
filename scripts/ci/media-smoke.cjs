'use strict';
// Run through stdin from /app in the final backend image. No DB or external IO.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const syncFs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Readable } = require('node:stream');
const { spawnSync } = require('node:child_process');
const { receiveVideo } = require('./src/services/media/conversion');

function ff(args) {
    const result = spawnSync('ffmpeg', args, { timeout: 30000, encoding: 'utf8' });
    assert.equal(result.status, 0, result.error?.message || result.stderr);
    return result.stdout;
}

async function main() {
    assert.equal(process.getuid(), 1000, 'Backend must run as UID 1000');
    assert.equal(process.versions.node.split(".")[0], "24");
    assert.equal(syncFs.existsSync("/usr/local/lib/node_modules/npm"), false);
    for (const bin of ["npm", "npx", "yarn"]) {
      const result = spawnSync("sh", [
        "-c",
        'if command -v "$1" >/dev/null 2>&1; then exit 0; else exit 1; fi',
        "sh",
        bin,
      ]);

      assert.ifError(result.error);
      assert.equal(result.signal, null);
      assert.equal(result.status, 1, bin + " should not ship");
    }
    for (const dep of ['mongoose', 'express', 'bcryptjs', 'jsonwebtoken', 'joi']) require(dep);
    console.log('PASS: runtime, non-root identity, dependencies and absence of global package tools');

    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'movie-shop-smoke-'));
    try {
        const mediaDir = path.join(root, 'media');
        for (const [format, codec, mime] of [
            ['avi', 'mpeg4', 'video/x-msvideo'],
            ['3gp', 'h263', 'video/3gpp'],
            ['mov', 'mpeg4', 'video/quicktime'],
            ['mkv', 'mpeg4', 'video/x-matroska'],
            ['webm', 'libvpx-vp9', 'video/webm'],
            ['mp4', 'mpeg4', 'video/mp4'],
        ]) {
            const fixture = path.join(root, 'fixture.' + format);
            ff(['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
                'color=c=blue:s=176x144:r=15', '-t', '1', '-c:v', codec,
                '-an', '-y', fixture]);
            const bytes = await fs.readFile(fixture);
            const request = Readable.from([bytes]);
            request.headers = {
                'content-type': mime, 'content-length': String(bytes.length),
                'x-video-format': format, 'x-video-quality': '720',
            };
            request.complete = true;
            const info = await receiveVideo(request, mediaDir, 2 * 1024 * 1024);
            assert.ok(info.durationSeconds > 0 && info.sizeBytes > 0);
            assert.ok((await fs.stat(path.join(mediaDir, info.revision + '.mp4'))).isFile());
            console.log('PASS: ' + format.toUpperCase() + ' converts to playable MP4');
        }
        const files = await fs.readdir(mediaDir);
        assert.equal(files.length, 6);
        assert.ok(files.every(file => file.endsWith('.mp4')));
    } finally {
        await fs.rm(root, { recursive: true, force: true });
    }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
