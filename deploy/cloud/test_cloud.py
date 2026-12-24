import io,json,os,tarfile,tempfile,unittest,importlib.util
from pathlib import Path
from cloud import validate_release,db_name,domain,cidr,email,ensure_config,private_write,Refusal,REPOSITORY
from backup import media_inventory,check_references,hash_file,verify_payload,unpack_bundle,restore_tool_uri,MEDIA_NAME
ROOT=Path(__file__).resolve().parents[2]
def load_module(name,path):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
gate=load_module('gate',ROOT/'scripts/ci/scan-gate.py')
guard=load_module('guard',ROOT/'scripts/ci/secret-paths.py')
MEDIA='12345678-1234-1234-1234-123456789abc.mp4'
URI='mongodb+srv://demo:placeholder@cluster.mongodb.net/movie_shop_cloud_demo?retryWrites=true&w=majority'
def release():
    return {'repository':REPOSITORY,'commit':'a'*40,'arch':'arm64','images':{c:f'ghcr.io/{REPOSITORY}-{c}@sha256:'+'a'*64 for c in ('backend','web','edge')}}
def tar_add(tf,name,b=b'x',kind=tarfile.REGTYPE):
    info=tarfile.TarInfo(name);info.type=kind;info.size=len(b) if kind==tarfile.REGTYPE else 0
    if kind==tarfile.SYMTYPE:info.linkname='/etc/passwd'
    tf.addfile(info,io.BytesIO(b) if kind==tarfile.REGTYPE else None)
class CloudTests(unittest.TestCase):
    def test_release_only_accepts_correct_repo_and_digests(self):
        self.assertEqual(validate_release(release(),'arm64')['arch'],'arm64')
        for modified in [{'repository':'other/repo'},{'commit':'latest'},{'arch':'amd64'},{'images':{'backend':'evil/backend:latest'}}]:
            with self.assertRaises(Refusal):validate_release({**release(),**modified},'arm64')
        r=release();r['images']['edge']+=':latest'
        with self.assertRaises(Refusal):validate_release(r)
    def test_cloud_different_db_and_tls(self):
        self.assertEqual(db_name(URI),'movie_shop_cloud_demo')
        for u in [URI.replace('movie_shop_cloud_demo','movie_shop_staging'), URI+'&tls=false',URI+'&tlsAllowInvalidHostnames=true',URI+'&dbName=other',URI.replace('mongodb+srv','mongodb'),URI.replace('cluster.mongodb.net','evil.test')]:
            with self.assertRaises(Refusal):db_name(u)
    def test_drill_new_database_only(self):
        self.assertEqual(db_name(URI.replace('movie_shop_cloud_demo','movie_shop_restore_dec24'),'restore'),'movie_shop_restore_dec24')
        for name in ['movie_shop_cloud_demo','movie_shop_restore','movie_shop_live','admin']:
            with self.assertRaises(Refusal):db_name(URI.replace('movie_shop_cloud_demo',name),'restore')
    def test_restore_archive_uri_removes_path_and_keeps_auth_source(self):
        uri=URI.replace('movie_shop_cloud_demo','movie_shop_restore_dec24')
        self.assertNotIn('movie_shop_restore_dec24',restore_tool_uri(uri))
        self.assertIn('authSource=admin',restore_tool_uri(uri))
        self.assertIn('authSource=custom',restore_tool_uri(uri+'&authSource=custom'))
    def test_domain_and_ip_injection_rejected(self):
        self.assertEqual(domain('Demo.duckdns.org'),'demo.duckdns.org')
        self.assertEqual(cidr('1.1.1.1'),'1.1.1.1/32')
        for bad in ['http://demo.duckdns.org','demo.duckdns.org/path','demo.duckdns.org\nrespond 200','demo.example.org']:
            with self.assertRaises(Refusal):domain(bad)
        for bad in ['0.0.0.0/0','10.0.0.1','1.1.1.1/24','1.1.1.1\nfoo']:
            with self.assertRaises(Refusal):cidr(bad)
        with self.assertRaises(Refusal):email('a@example.org\nfoo')
    def test_config_matches_explicit_release(self):
        r=release();s={'MOVIE_SHOP_DOMAIN':'demo.duckdns.org','MOVIE_SHOP_ACME_EMAIL':'a@example.org','MOVIE_SHOP_ALLOWED_CIDR':'1.1.1.1/32',**{f'MOVIE_SHOP_{c.upper()}_IMAGE':v for c,v in r['images'].items()}}
        self.assertEqual(ensure_config(s,r),s)
        with self.assertRaises(Refusal):ensure_config({**s,'OPAY_ENABLED':'true'},r)
        with self.assertRaises(Refusal):ensure_config({**s,'MOVIE_SHOP_BACKEND_IMAGE':'latest'},r)
    def test_no_overwrite_private_writes(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'secret';private_write(p,'test')
            with self.assertRaises(FileExistsError):private_write(p,'replacement')
            self.assertEqual(p.read_text(),'test')
            private_write(p,'new',True);self.assertEqual(p.read_text(),'new')
            if os.name=='posix':self.assertEqual(p.stat().st_mode & 0o777,0o600)
    def test_media_safe_extract_and_refs(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'media.tar.gz';out=Path(d)/'out';out.mkdir()
            with tarfile.open(p,'w:gz') as tf:tar_add(tf,'./',b'',tarfile.DIRTYPE);tar_add(tf,'./'+MEDIA,b'video fixture')
            files=media_inventory(p,out);self.assertEqual(files,{MEDIA:13});self.assertEqual((out/MEDIA).read_bytes(),b'video fixture')
            check_references([[MEDIA,13]],files)
            with self.assertRaises(Refusal):check_references([[MEDIA,12]],files)
    def test_media_rejects_traversal_links_and_duplicates(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'media.tar.gz'
            for name,kind,duplicate in [('../'+MEDIA,tarfile.REGTYPE,False),(MEDIA,tarfile.SYMTYPE,False),('/'+MEDIA,tarfile.REGTYPE,False),(MEDIA,tarfile.REGTYPE,True),('pending.tmp',tarfile.REGTYPE,False)]:
                with tarfile.open(p,'w:gz') as tf:
                    tar_add(tf,name,b'video',kind)
                    if duplicate:tar_add(tf,name,b'video')
                with self.assertRaises(Refusal):media_inventory(p)
    def test_bundle_checksums(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d);(p/'database.archive.gz').write_bytes(b'data')
            with tarfile.open(p/'media.tar.gz','w:gz') as tf:tar_add(tf,MEDIA,b'video')
            manifest={'version':1,'snapshot':{'media':[[MEDIA,5]]},'mediaFiles':{MEDIA:5},'sha256':{n:hash_file(p/n) for n in ['database.archive.gz','media.tar.gz']}}
            (p/'manifest.json').write_text(json.dumps(manifest));self.assertEqual(verify_payload(p),manifest)
            (p/'database.archive.gz').write_bytes(b'oops')
            with self.assertRaises(Refusal):verify_payload(p)
    def test_bundle_rejects_foreign_paths(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'bundle.tar'
            with tarfile.open(p,'w') as tf:tar_add(tf,'../private')
            with self.assertRaises(Refusal):unpack_bundle(p,Path(d))
    def test_scan_gate_counts_and_rejects_invalid_report(self):
        report={'SchemaVersion':2,'ArtifactType':'container_image','Results':[{'Vulnerabilities':[{'Severity':'CRITICAL'},{'Severity':'HIGH','FixedVersion':'1.0'},{'Severity':'HIGH'}]}]}
        self.assertEqual(gate.counts(report),{'critical':1,'high_fixable':1,'high_unfixed':1})
        with self.assertRaises(ValueError):gate.counts({})
    def test_private_paths(self):
        for path in ['backend/.env copy.test','backend/.env.test','deploy/cloud/secrets/a.txt','deploy/cloud/state/cloud.env','backup.gpg','backend/private-media/file.mp4']:
            self.assertTrue(guard.blocked(path))
        for path in ['.env.example','frontend/src/App.jsx','deploy/cloud/compose.yaml','backend/src/services/runtime/config.js']:
            self.assertFalse(guard.blocked(path))
if __name__=='__main__':unittest.main()
