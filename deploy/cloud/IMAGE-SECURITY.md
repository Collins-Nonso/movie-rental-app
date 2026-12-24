# Movie Shop container security remediation (Lessons 70–72)

The AMD64 scan for commit cbb4478 found 18 critical and 22 fixable high backend findings, 9 fixable high web findings and 21 fixable high edge findings. These counts include package-level duplicates. No ARM64 report was supplied when this candidate was prepared.

## Changes
- Backend: switch both build and runtime to Alpine 3.25. Its stable community repository supplies FFmpeg 9.1 for x86_64 and aarch64. Install FFmpeg >=9.1 to address the affected older FFmpeg family in the report. Production dependencies stay locked via npm ci; only Node and production modules enter the final image, eliminating npm's global tar and promzard from runtime. UID 1000 and private media path retained.
- Web: retain Nginx and the existing build/config, apply available Alpine OS updates.
- Edge: compile standard Caddy v2.11.9 with Go 1.27.5, golang.org/x/net v0.64.0 and github.com/klauspost/compress v1.20.2. The Go dependency versions are selected from the report's fixed versions, with checksum verification left enabled. The transitive module graph and go.sum are produced during the build. The base uses Alpine 3.25 and applies OS upgrades. The existing Caddyfile, mount paths and ports are unchanged.
- CI: build the custom edge image and run offline smoke checks on all three runtime images after scanning and before publishing. Do not modify the severity thresholds or exclude vulnerabilities. Fresh reports are required on both architectures.

## Validation / limitations
Python deployment checks, workflow structure, script syntax, and six conversion paths against the preparation environment's FFmpeg 7.1.6 were checked. Docker, the updated FFmpeg 9.1 packages, the custom Caddy compilation and fresh native Trivy verification were not executable here. These changes are a candidate, not a certified clean release. New or architecture-specific findings may require another iteration. Do not deploy until native build, scan, gate, smoke and publish all succeed. Keep OPay disabled.

Sources:
- https://pkgs.alpinelinux.org/package/v3.25/community/x86_64/ffmpeg
- https://pkgs.alpinelinux.org/package/v3.25/community/aarch64/ffmpeg
- https://github.com/nodejs/docker-node/blob/main/docs/BestPractices.md
- https://caddyserver.com/docs/build
- https://github.com/caddyserver/caddy/issues/8554
