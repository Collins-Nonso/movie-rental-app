"""Reject accidental tracked private files; report filenames only, never contents."""
import subprocess, sys
from pathlib import PurePosixPath
def blocked(name):
    p=PurePosixPath(name.lower())
    if any(x in {'secrets','private-media','backups','node_modules','state','test-results','playwright-report'} for x in p.parts):
        return True
    leaf=p.name
    return (leaf.startswith('.env') and leaf not in {'.env.example','.env.test.example','.env.production.example'}) or leaf.endswith(('.pem','.key','.pfx','.p12','.gpg','.archive','.bson')) or leaf in {'id_rsa','id_ed25519'}
if __name__=='__main__':
    files=subprocess.check_output(['git','ls-files','-z']).decode('utf8').split('\0')
    bad=[p for p in files if p and blocked(p)]
    if bad:
        print('Private paths tracked (remove safely and rotate any exposed credentials):',*bad,sep='\n',file=sys.stderr)
        sys.exit(1)
    print('Tracked private-path check passed')
