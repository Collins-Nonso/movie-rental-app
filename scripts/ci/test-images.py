"""Smoke test final local images with no database, payment credentials or external network."""
import argparse
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
IMAGES = {name: f"movie-shop-{name}:ci" for name in ("backend", "web", "edge")}


def run(*args, data=None):
    subprocess.run(args, cwd=ROOT, input=data, check=True)


def build():
    for name, context in (("backend", "backend"), ("web", "frontend"), ("edge", "deploy/cloud/edge")):
        run("docker", "build", "--pull", "-t", IMAGES[name], context)


def smoke():
    common = ("docker", "run", "--rm", "--network", "none", "--read-only",
              "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--tmpfs", "/tmp")
    run(*common, "-i", IMAGES["backend"], "node", "-",
        data=(ROOT / "scripts/ci/media-smoke.cjs").read_bytes())
    run(*common, "--add-host", "backend:127.0.0.1", IMAGES["web"], "-t")
    run(*common, "--tmpfs", "/data", "--tmpfs", "/config", "-i",
        "-e", "MOVIE_SHOP_DOMAIN=movie-shop-smoke.duckdns.org",
        "-e", "MOVIE_SHOP_ACME_EMAIL=smoke@example.test",
        "-e", "MOVIE_SHOP_ALLOWED_CIDR=192.0.2.10/32",
        IMAGES["edge"], "caddy", "validate", "--config", "/dev/stdin", "--adapter", "caddyfile",
        data=(ROOT / "deploy/cloud/Caddyfile").read_bytes())
    print("ALL FINAL CONTAINER SMOKE CHECKS PASSED", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--build", action="store_true", help="Build all images before smoke tests")
    args = parser.parse_args()
    if args.build:
        build()
    smoke()
