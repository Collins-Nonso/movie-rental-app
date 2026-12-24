#!/usr/bin/env python3
"""Operator-controlled HTTPS demo deployer. No production or test URI accepted."""
import argparse, getpass, ipaddress, json, os, platform, re, secrets, subprocess, sys
from pathlib import Path
from urllib.parse import urlparse, parse_qsl
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
STATE=HERE/'state'
SEC=HERE/'secrets'
CONFIG=STATE/'cloud.env'
CURRENT=STATE/'release.json'
PREVIOUS=STATE/'previous-release.json'
REPOSITORY='collins-nonso/movie-rental-app'
COMPONENTS=('backend','web','edge')
KEYS={'MOVIE_SHOP_DOMAIN','MOVIE_SHOP_ACME_EMAIL','MOVIE_SHOP_ALLOWED_CIDR',*(f'MOVIE_SHOP_{c.upper()}_IMAGE' for c in COMPONENTS)}
class Refusal(Exception):pass

def require(condition,message):
    if not condition:raise Refusal(message)

def private_dir(p):
    p.mkdir(mode=0o700,parents=True,exist_ok=True)
    require(p.is_dir() and not p.is_symlink(),'Private directory must not be a symlink')
    p.chmod(0o700)

def private_write(p,value,replace=False):
    require(not p.is_symlink(),'Refusing symlink')
    if replace:
        temp=p.with_name(p.name+'.tmp-'+secrets.token_hex(4))
        try:
            private_write(temp,value)
            os.replace(temp,p)
        finally:
            temp.unlink(missing_ok=True)
    else:
        with os.fdopen(os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),'w',encoding='utf8') as f:f.write(value)

def db_name(uri,kind='demo'):
    # Deliberately narrower than the drivers' full URI grammar.
    require(isinstance(uri,str) and uri.startswith('mongodb+srv://') and not any(c.isspace() for c in uri),'Use an Atlas SRV URI with an explicit isolated database')
    try:
        u=urlparse(uri)
        require(bool(u.hostname) and u.username and u.password and u.port is None and not u.fragment,'Invalid Atlas credentials or URI')
        require(u.hostname.endswith('.mongodb.net'),'Use an Atlas hostname')
        require(';' not in u.query,'Use ampersands between URI options')
        name=u.path[1:]
        prefix='movie_shop_cloud_demo' if kind=='demo' else 'movie_shop_restore'
        pattern=prefix+r'(?:_[a-z0-9_]+)?' if kind=='demo' else prefix+r'_[a-z0-9_]+'
        require(bool(re.fullmatch(pattern,name)) and len(name)<=63,'Incorrect isolated database name')
        for key,val in parse_qsl(u.query,keep_blank_values=True):
            k,v=key.lower(),val.lower()
            require(not ((k in {'tls','ssl'} and v!='true') or (k in {'tlsinsecure','tlsallowinvalidcertificates','tlsallowinvalidhostnames'} and v!='false') or k=='dbname'),'Unsafe database URI options')
        return name
    except ValueError:raise Refusal('Invalid Atlas URI') from None

def domain(value):
    name=value.strip().lower()
    require(bool(re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.duckdns\.org',name)),'Enter an available Duck DNS hostname, without scheme or port')
    return name

def cidr(value):
    try:
        ip=ipaddress.IPv4Address(value.strip().removesuffix('/32'))
        require(ip.is_global and not ip.is_multicast and not ip.is_reserved,'Enter your actual public IPv4 address')
        return str(ip)+'/32'
    except ValueError:raise Refusal('Enter one public IPv4 address, not a network range') from None

def email(value):
    value=value.strip()
    require(bool(re.fullmatch(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}',value)),'Invalid ACME email')
    return value

def local_arch():
    a=platform.machine().lower()
    return {'x86_64':'amd64','amd64':'amd64','aarch64':'arm64','arm64':'arm64'}.get(a,'')

def validate_release(data,arch=None):
    require(isinstance(data,dict) and set(data)=={'repository','commit','arch','images'},'Unexpected release manifest')
    require(data.get('repository')==REPOSITORY,'Release is not from your Movie Shop repository')
    require(isinstance(data['commit'],str) and bool(re.fullmatch(r'[a-f0-9]{40}',data['commit'])),'Invalid release commit')
    require(data['arch'] in {'arm64','amd64'} and (arch is None or data['arch']==arch),'Wrong release architecture')
    require(isinstance(data['images'],dict) and set(data['images'])==set(COMPONENTS),'Missing release images')
    for c,ref in data['images'].items():
        require(isinstance(ref,str) and bool(re.fullmatch(r'ghcr\.io/'+re.escape(REPOSITORY)+'-'+c+r'@sha256:[a-f0-9]{64}',ref)),'Only digest-pinned images from your release are accepted')
    return data

def read_release(path,check_commit=False):
    data=validate_release(json.loads(Path(path).read_text()),local_arch())
    if check_commit:
        head=subprocess.check_output(['git','-C',str(ROOT),'rev-parse','HEAD'],text=True).strip()
        require(data['commit']==head,'Checkout the exact release commit before deploying')
        status=subprocess.check_output(['git','-C',str(ROOT),'status','--porcelain'],text=True)
        require(not status.strip(),'Cloud checkout has uncommitted files')
    return data

def ensure_config(settings,release):
    require(set(settings)==KEYS,'Cloud configuration is incomplete or has unexpected keys')
    require(settings['MOVIE_SHOP_DOMAIN']==domain(settings['MOVIE_SHOP_DOMAIN']),'Invalid configured domain')
    email(settings['MOVIE_SHOP_ACME_EMAIL'])
    require(settings['MOVIE_SHOP_ALLOWED_CIDR']==cidr(settings['MOVIE_SHOP_ALLOWED_CIDR']),'Invalid preview IP')
    for c in COMPONENTS:
        require(settings[f'MOVIE_SHOP_{c.upper()}_IMAGE']==release['images'][c],'Image configuration differs from saved release')
    return settings

def settings_from_file(path):
    result={}
    for line in path.read_text().splitlines():
        key,sep,value=line.partition('=')
        require(sep and key not in result,'Malformed cloud configuration')
        result[key]=value
    return result

def active_settings():
    release=read_release(CURRENT)
    settings=ensure_config(settings_from_file(CONFIG),release)
    db_name((SEC/'mongodb-uri.txt').read_text().strip())
    jwt=(SEC/'jwt-access-secret.txt').read_text().strip()
    require(bool(re.fullmatch('[a-f0-9]{128}',jwt)),'Invalid access secret; do not replace an existing secret automatically')
    return settings,release

def write_settings(settings,release,replace=False):
    for c in COMPONENTS:settings[f'MOVIE_SHOP_{c.upper()}_IMAGE']=release['images'][c]
    ensure_config(settings,release)
    private_write(CONFIG,''.join(f'{k}={v}\n' for k,v in sorted(settings.items())),replace)
    private_write(CURRENT,json.dumps(release,indent=2)+'\n',replace)

def clean_env():
    return {k:v for k,v in os.environ.items() if not k.startswith(('MOVIE_SHOP_','COMPOSE_'))}

def compose(*args,**kwargs):
    # All file paths fixed; never read a development .env from the calling directory.
    active_settings()
    base=['docker','compose','--project-name','movie-shop-cloud','--project-directory',str(HERE),'--env-file',str(CONFIG),'-f',str(HERE/'compose.yaml')]
    return subprocess.run(base+list(args),cwd=HERE,env=clean_env(),check=True,**kwargs)

def confirm(prompt,word):
    require(input(f'{prompt} (type {word}): ').strip()==word,'Canceled')

def prepare(path):
    require(os.name=='posix' and os.getuid()==1000,'Use the Ubuntu VM user with UID 1000 (the backend container user); do not run as root')
    require(not any(p.exists() for p in [CONFIG,CURRENT,SEC/'mongodb-uri.txt',SEC/'jwt-access-secret.txt']),'Existing cloud configuration will not be overwritten')
    release=read_release(path,True)
    for p in [SEC,STATE]:
        private_dir(p)
    for p in [CONFIG,CURRENT,SEC/'mongodb-uri.txt',SEC/'jwt-access-secret.txt']:
        check=subprocess.run(['git','-C',str(ROOT),'check-ignore','--quiet',str(p)],check=False)
        require(check.returncode==0,'Sensitive cloud path is not Git-ignored')
        tracked=subprocess.check_output(['git','-C',str(ROOT),'ls-files','--',str(p)],text=True)
        require(not tracked,'Cloud private path was tracked; stop and review')
    settings={'MOVIE_SHOP_DOMAIN':domain(input('Duck DNS hostname: ')),
              'MOVIE_SHOP_ACME_EMAIL':email(input('ACME certificate contact email: ')),
              'MOVIE_SHOP_ALLOWED_CIDR':cidr(input('Your Windows computer public IPv4: '))}
    confirm('Use a dedicated cloud-demo Atlas user, empty demo database, and no real customer data','DEMO')
    uri=getpass.getpass('Cloud-demo Atlas URI: ').strip()
    db_name(uri)
    private_write(SEC/'mongodb-uri.txt',uri+'\n')
    private_write(SEC/'jwt-access-secret.txt',secrets.token_hex(64)+'\n')
    write_settings(settings,release)
    print('Cloud demo prepared. Secrets remain private; no payment credentials accepted.')

def up(pull=True):
    if pull:compose('pull')
    # Parse Caddyfile before starting/replacing containers.
    compose('run','--rm','--no-deps','--entrypoint','caddy','edge','validate','--config','/etc/caddy/Caddyfile','--adapter','caddyfile')
    compose('up','-d','--no-build','--pull','never','--wait','--wait-timeout','240')
    compose('ps')
    print('Containers are up. Verify HTTPS externally from your allowed Windows IP.')

def admin():
    confirm('Create a new cloud-demo administrator only','DEMO')
    address=input('Administrator email: ').strip()
    password=getpass.getpass('Unique password (12+ characters, up to 72 UTF-8 bytes): ')
    require(password==getpass.getpass('Repeat password: '),'Passwords do not match')
    require(12<=len(password) and len(password.encode())<=72,'Invalid password length')
    compose('exec','-T','backend','node','src/scripts/createStagingAdmin.js',input=json.dumps({'email':address,'password':password}),text=True)

def change_ip():
    settings,rel=active_settings()
    settings['MOVIE_SHOP_ALLOWED_CIDR']=cidr(input('New Windows public IPv4: '))
    write_settings(settings,rel,True)
    compose('up','-d','--no-deps','--force-recreate','--pull','never','edge')
    print('Preview IP changed.')

def switch_release(path):
    settings,old=active_settings()
    new=read_release(path,True)
    require(new['commit']!=old['commit'],'Release already configured')
    confirm('Confirm a verified encrypted backup and reviewed release reports; database changes must be compatible','DEPLOY')
    private_write(PREVIOUS,json.dumps(old,indent=2)+'\n',True)
    write_settings(settings,new,True)
    up()

def rollback():
    settings,old=active_settings()
    require(PREVIOUS.exists(),'No previous release recorded')
    target=read_release(PREVIOUS,True)
    confirm('Confirm the checked-out previous release is database-compatible. This rolls back images only, not data','ROLLBACK')
    write_settings(settings,target,True)
    private_write(PREVIOUS,json.dumps(old,indent=2)+'\n',True)
    up()

def main():
    parser=argparse.ArgumentParser()
    sub=parser.add_subparsers(dest='command',required=True)
    for cmd in ['prepare','switch-release']:sub.add_parser(cmd).add_argument('release',type=Path)
    for cmd in ['up','status','admin','allow-ip','stop-backend','start-backend','rollback','stop']:sub.add_parser(cmd)
    a=parser.parse_args()
    if a.command=='prepare':prepare(a.release)
    elif a.command=='switch-release':switch_release(a.release)
    elif a.command=='up':up()
    elif a.command=='status':compose('ps')
    elif a.command=='admin':admin()
    elif a.command=='allow-ip':change_ip()
    elif a.command=='stop-backend':compose('stop','backend')
    elif a.command=='start-backend':compose('up','-d','--no-build','--pull','never','--wait','--wait-timeout','180','backend')
    elif a.command=='rollback':rollback()
    elif a.command=='stop':compose('stop')

if __name__=='__main__':
    try:main()
    except Refusal as e:print('STOP:',e,file=sys.stderr);sys.exit(1)
    except (OSError,ValueError,TypeError,KeyError,subprocess.CalledProcessError):
        print('STOP: Configuration or command failed. Inspect sanitized diagnostics and verify the cloud state; never share secrets.',file=sys.stderr);sys.exit(1)
