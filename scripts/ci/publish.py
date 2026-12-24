"""Publish the exact local images that passed the scan; record registry digests."""
import json, os, re, subprocess
from pathlib import Path
def run(*args):
    return subprocess.check_output(args,text=True).strip()
repo=os.environ['GITHUB_REPOSITORY'].lower()
commit=os.environ['GITHUB_SHA']
arch=os.environ['ARCH']
if not re.fullmatch(r'[a-z0-9_.-]+/[a-z0-9_.-]+',repo) or not re.fullmatch(r'[a-f0-9]{40}',commit) or arch not in {'amd64','arm64'}:
    raise SystemExit('Invalid release metadata')
manifest={'repository':repo,'commit':commit,'arch':arch,'images':{}}
for component in ('backend','web','edge'):
    base=f'ghcr.io/{repo}-{component}'
    tag=f'{base}:{commit}-{arch}'
    local=f'movie-shop-{component}:ci'
    actual=run('docker','image','inspect','--format','{{.Architecture}}',local)
    if actual!=arch:raise SystemExit('Unexpected architecture')
    subprocess.run(['docker','tag',local,tag],check=True)
    out=run('docker','push',tag)
    matches=re.findall(r'digest:\s*(sha256:[a-f0-9]{64})\s+size:',out)
    if len(matches)!=1:raise SystemExit('Could not determine pushed digest')
    manifest['images'][component]=f'{base}@{matches[0]}'
Path(f'release-{arch}.json').write_text(json.dumps(manifest,indent=2)+'\n')
print('Scanned image digests recorded for',commit,arch)
