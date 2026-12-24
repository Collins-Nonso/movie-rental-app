#!/usr/bin/env python3
"""Offline-consistent encrypted demo backup and non-destructive restore drill."""
import argparse, datetime as dt, getpass, hashlib, json, os, re, shutil, subprocess, sys, tarfile, tempfile
from pathlib import Path
from urllib.parse import urlparse,urlunparse,parse_qsl,urlencode
from cloud import HERE,ROOT,SEC,Refusal,require,private_dir,private_write,db_name,active_settings,compose,confirm,clean_env
TOOLS='mongo:8.0'
VOLUME='movie-shop-cloud_private_media'
MEMBERS={'database.archive.gz','media.tar.gz','manifest.json'}
MEDIA_NAME=re.compile(r'[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.mp4')
MAX_MEDIA=512*1024*1024
SNAPSHOT_JS=r"""
const fs=require('fs');
try {
 const conn=connect(fs.readFileSync('/work/uri.txt','utf8').trim());
 const names=conn.getCollectionInfos().filter(c=>c.type==='collection').map(c=>c.name).sort();
 const counts={};
 for(const name of names) counts[name]=conn.getCollection(name).countDocuments({});
 const media=names.includes('moviemedias')?conn.getCollection('moviemedias').find({},{_id:0,revision:1,sizeBytes:1}).sort({revision:1}).toArray().map(m=>[String(m.revision)+'.mp4',Number(m.sizeBytes)]):[];
 print(JSON.stringify({database:conn.getName(),counts,media}));
 quit(0);
} catch { quit(1); }
"""

def hash_file(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        while chunk:=f.read(1024*1024):h.update(chunk)
    return h.hexdigest()

def tools_run(work,*args):
    # Official disposable database-tools container. Mount only the private work dir.
    # No URI on the process command line or in Docker environment variables.
    run=['docker','run','--rm','--user',f'{os.getuid()}:{os.getgid()}','--cap-drop','ALL','--security-opt','no-new-privileges','-e','HOME=/tmp','--mount',f'type=bind,src={work},dst=/work',TOOLS,*args]
    proc=subprocess.run(run,env=clean_env(),stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    require(proc.returncode==0,'MongoDB tool failed (check Docker image, Atlas access, isolated credentials and database name; raw logs withheld)')
    return proc.stdout.strip()

def config_files(work,uri):
    private_write(work/'uri.txt',uri+'\n',True)
    # JSON quoted string is valid YAML and prevents option injection.
    private_write(work/'mongo.yaml','uri: '+json.dumps(uri)+'\n',True)
    private_write(work/'snapshot.js',SNAPSHOT_JS,True)

def restore_tool_uri(uri):
    # Avoid setting an implicit --db for archive namespace remapping. Atlas
    # SRV uses admin authentication unless an explicit authSource is given.
    db_name(uri,'restore')
    u=urlparse(uri);options=parse_qsl(u.query,keep_blank_values=True)
    if not any(k.lower()=='authsource' for k,v in options):options.append(('authSource','admin'))
    return urlunparse((u.scheme,u.netloc,'/','',urlencode(options),''))

def snapshot(work,expected):
    output=tools_run(work,'mongosh','--nodb','--quiet','--file','/work/snapshot.js')
    result=json.loads(output.splitlines()[-1])
    require(result.get('database')==expected and isinstance(result.get('counts'),dict) and isinstance(result.get('media'),list),'Snapshot does not match the selected database')
    require(all(isinstance(k,str) and type(v) is int and v>=0 for k,v in result['counts'].items()),'Invalid collection counts')
    return result

def media_inventory(path,extract_dir=None):
    """Only root directory plus UUID.mp4 files; reject traversal, links, duplicates."""
    files={}
    with tarfile.open(path,'r:gz') as tf:
        for member in tf:
            name=member.name
            if member.isdir() and name in {'.','./'}:continue
            if name.startswith('./'):name=name[2:]
            require(member.isfile() and bool(MEDIA_NAME.fullmatch(name)) and name not in files and 0<member.size<=MAX_MEDIA,'Invalid member in private-media archive (unexpected temp file, link or unsafe path)')
            files[name]=member.size
            with tf.extractfile(member) as f:
                if extract_dir is not None:
                    with (extract_dir/name).open('xb') as out:shutil.copyfileobj(f,out,1024*1024)
                else:
                    while f.read(1024*1024):pass
    return files

def check_references(media,inventory):
    for record in media:
        require(isinstance(record,list) and len(record)==2 and isinstance(record[0],str) and type(record[1]) is int,'Invalid media metadata')
        require(inventory.get(record[0])==record[1],'A database media reference is missing or has the wrong file size')

def verify_payload(work):
    manifest=json.loads((work/'manifest.json').read_text())
    require(manifest.get('version')==1 and set(manifest.get('sha256',{}))==MEMBERS-{'manifest.json'},'Unsupported backup manifest')
    for name,digest in manifest['sha256'].items():
        require(isinstance(digest,str) and bool(re.fullmatch('[a-f0-9]{64}',digest)) and hash_file(work/name)==digest,'Backup checksum mismatch')
    files=media_inventory(work/'media.tar.gz')
    require(files==manifest.get('mediaFiles'),'Media archive inventory mismatch')
    check_references(manifest['snapshot']['media'],files)
    return manifest

def unpack_bundle(bundle,work):
    seen=set()
    with tarfile.open(bundle,'r:') as tf:
        for member in tf:
            require(member.isfile() and member.name in MEMBERS and member.name not in seen,'Invalid backup bundle entry')
            seen.add(member.name)
            with tf.extractfile(member) as src,(work/member.name).open('xb') as dst:shutil.copyfileobj(src,dst,1024*1024)
    require(seen==MEMBERS,'Backup bundle incomplete')

def directory():
    path=Path.home()/'.movie-shop-backups'
    require(not path.is_relative_to(ROOT),'Backup location must be outside Git checkout')
    private_dir(path)
    return path.resolve()

def media_backup(work,backend_image):
    status=subprocess.run(['docker','volume','inspect',VOLUME],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    require(status.returncode==0,'Existing cloud media volume not found')
    with (work/'media.tar.gz').open('xb') as file:
        proc=subprocess.run(['docker','run','--rm','--user','1000:1000','--cap-drop','ALL','--security-opt','no-new-privileges','--mount',f'type=volume,source={VOLUME},target=/media,readonly','--entrypoint','tar',backend_image,'-C','/media','-czf','-','.'],stdout=file)
        require(proc.returncode==0,'Private-media backup failed')

def assert_stopped():
    res=compose('ps','-a','-q','backend',stdout=subprocess.PIPE,text=True)
    ids=res.stdout.split()
    require(len(ids)==1,'Expected exactly one existing cloud backend container')
    state=subprocess.check_output(['docker','inspect','--format','{{.State.Status}}',ids[0]],text=True).strip()
    require(state=='exited','Stop the demo backend first so database and media writes are quiescent')

def create():
    settings,release=active_settings()
    assert_stopped()
    confirm('Confirm all cloud-demo writers are stopped, no other process uses this database, and sufficient disk space exists','BACKUP')
    out=directory()
    uri=(SEC/'mongodb-uri.txt').read_text().strip()
    source=db_name(uri)
    stamp=dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    final=out/f'movie-shop-demo-{stamp}.tar.gpg'
    require(not final.exists(),'Backup output already exists')
    with tempfile.TemporaryDirectory(prefix='.work-',dir=out) as tmp:
        work=Path(tmp)
        config_files(work,uri)
        before=snapshot(work,source)
        tools_run(work,'mongodump','--config=/work/mongo.yaml','--db='+source,'--archive=/work/database.archive.gz','--gzip','--quiet')
        media_backup(work,settings['MOVIE_SHOP_BACKEND_IMAGE'])
        assert_stopped()
        after=snapshot(work,source)
        require(before==after,'Database changed during backup; retry after stopping all writers (TTL cleanup may also alter counts)')
        inventory=media_inventory(work/'media.tar.gz')
        check_references(after['media'],inventory)
        manifest={'version':1,'createdAt':stamp,'release':release,'snapshot':after,'mediaFiles':inventory,'sha256':{name:hash_file(work/name) for name in MEMBERS-{'manifest.json'}}}
        private_write(work/'manifest.json',json.dumps(manifest,indent=2))
        verify_payload(work)
        bundle=work/'bundle.tar'
        with tarfile.open(bundle,'w') as tf:
            for name in sorted(MEMBERS):tf.add(work/name,arcname=name,recursive=False)
        # Passphrase supplied directly to GnuPG's pinentry. Never print/record it.
        encrypted=work/'encrypted.gpg'
        subprocess.run(['gpg','--no-symkey-cache','--symmetric','--cipher-algo','AES256','--output',str(encrypted),str(bundle)],check=True)
        encrypted.chmod(0o600)
        require(encrypted.stat().st_size>0,'Encryption failed')
        os.link(encrypted,final) # atomic, cannot overwrite prior backup; same filesystem
    print('Encrypted backup:',final)
    print('Ciphertext SHA-256:',hash_file(final))
    print('Backend stays stopped; restart it explicitly. Copy ciphertext off-host and keep the passphrase separately.')

def drill(backup):
    out=directory()
    require(backup.is_file() and not backup.is_symlink(),'Encrypted backup not found')
    confirm('This restores only to a NEW isolated drill database; never use the demo, staging, development or live URI','DRILL')
    uri=getpass.getpass('New restore-only Atlas URI (movie_shop_restore_<suffix>): ').strip()
    target=db_name(uri,'restore')
    with tempfile.TemporaryDirectory(prefix='.drill-',dir=out) as tmp:
        work=Path(tmp)
        bundle=work/'decrypted.tar'
        subprocess.run(['gpg','--no-symkey-cache','--output',str(bundle),'--decrypt',str(backup)],check=True)
        unpack_bundle(bundle,work)
        manifest=verify_payload(work)
        source=manifest['snapshot']['database']
        require(bool(re.fullmatch(r'movie_shop_cloud_demo(?:_[a-z0-9_]+)?',source)) and source!=target,'Backup source or target invalid')
        config_files(work,uri)
        require(not snapshot(work,target)['counts'],'Drill database already contains collections; use a new database (no overwrite or drop)')
        private_write(work/'restore.yaml','uri: '+json.dumps(restore_tool_uri(uri))+'\n')
        tools_run(work,'mongorestore','--config=/work/restore.yaml','--archive=/work/database.archive.gz','--gzip','--nsInclude='+source+'.*','--nsFrom='+source+'.*','--nsTo='+target+'.*','--stopOnError','--quiet')
        restored=snapshot(work,target)
        require(restored['counts']==manifest['snapshot']['counts'],'Restored collection counts differ (TTL cleanup may also cause this); investigate before claiming success')
        require(sorted(restored['media'])==sorted(manifest['snapshot']['media']),'Restored media metadata differs')
        media_dir=work/'restored-media'
        media_dir.mkdir(mode=0o700)
        files=media_inventory(work/'media.tar.gz',media_dir)
        require(files==manifest['mediaFiles'],'Restored file inventory differs')
        check_references(restored['media'],files)
    print('RESTORE DRILL PASSED: collection counts, media references and extracted media sizes match.')
    print('Isolated database retained for review:',target,'; no running app was attached. Temporary extracted media removed.')

def main():
    parser=argparse.ArgumentParser()
    sub=parser.add_subparsers(dest='mode',required=True)
    sub.add_parser('create')
    sub.add_parser('drill').add_argument('backup',type=Path)
    arg=parser.parse_args()
    require(os.name=='posix','Run backup tools on Linux')
    if arg.mode=='create':create()
    else:drill(arg.backup.expanduser().absolute())

if __name__=='__main__':
    try:main()
    except Refusal as e:print('STOP:',e,file=sys.stderr);sys.exit(1)
    except (ValueError,TypeError,KeyError,IndexError,OSError,tarfile.TarError,subprocess.CalledProcessError):
        print('STOP: Backup or drill failed; never expose raw database credentials. No destructive cleanup performed. Check disk, GPG, Docker and Atlas access.',file=sys.stderr);sys.exit(1)
