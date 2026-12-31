#!/usr/bin/env python3
"""Freeze a native mini-game, verify it and drive the official WeChat CLI.
Only 'preview' and 'upload' send the project to WeChat. No login data is saved.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
import zlib

def require(ok, message):
    if not ok:
        raise ValueError(message)

def now():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')

def digest(buf):
    return hashlib.sha256(buf).hexdigest()

def read(path):
    return json.loads(path.read_text('utf-8-sig'))

def write(path, value):
    # No silent overwrite, including on concurrent invocations.
    with path.open('x', encoding='utf-8') as f:
        json.dump(value, f, ensure_ascii=False, indent=2)
        f.write('\n')

def git(repo, *args):
    cmd=['git','-C',str(repo),*args]
    r=subprocess.run(cmd,capture_output=True,timeout=60,env={**os.environ,'GIT_TERMINAL_PROMPT':'0'})
    require(r.returncode==0,'Git command failed. Check the repository, tag and remote access.')
    return r.stdout.decode().strip()

def revision(repo, tag, commit, remote=False):
    require(not commit or re.fullmatch(r'[a-f0-9]{40}|[a-f0-9]{64}',commit),'Use a full commit ID.')
    if tag:
        git(repo,'check-ref-format','refs/tags/'+tag)
        sha=git(repo,'rev-parse','--verify','refs/tags/'+tag+'^{commit}')
    else:
        sha=commit
    require(git(repo,'rev-parse','HEAD')==sha,'Use a clean checkout of the requested revision.')
    require(not git(repo,'status','--porcelain','--untracked-files=no'),'Tracked sources changed since this revision.')
    if remote:
        ref='refs/tags/'+tag if tag else 'refs/heads/main'
        refs=git(repo,'ls-remote','origin',ref,ref+'^{}')
        values={k:v for v,k in (x.split() for x in refs.splitlines())}
        require(values.get(ref+'^{}',values.get(ref))==sha,'origin tag or main is missing or points at a different commit.')
    return sha

def project_info(root):
    root=root.resolve(strict=True)
    config=read(root/'project.config.json')
    require(config.get('compileType')=='game','Expected compileType=game for a native mini-game.')
    require(config.get('setting',{}).get('urlCheck',True) is True,'Enable request domain verification in the build.')
    private=root/'project.private.config.json'
    if private.exists():
        require(not private.is_symlink(),'Unexpected symlink to private settings.')
        pref=read(private)
        require(pref.get('setting',{}).get('urlCheck',True) is True,'Re-enable domain checks in DevTools.')
        for field in ['appid','compileType','miniprogramRoot','minigameRoot']:
            require(field not in pref or pref[field]==config.get(field),'Private configuration overrides '+field)
    path=config.get('minigameRoot') or config.get('miniprogramRoot') or '.'
    target=(root/path).resolve()
    require(target==root or root in target.parents,'Game root must be inside the package.')
    require((target/'game.js').is_file() and (target/'game.js').stat().st_size>0,'Missing game.js')
    require(isinstance(read(target/'game.json'),dict),'Missing game.json object.')
    appid=config.get('appid','')
    actual=bool(re.fullmatch('wx[0-9a-fA-F]{16}',appid))
    require(actual or appid in ('touristappid','testappid',''),'Unrecognized game AppID format.')
    return appid, 'registered' if actual else 'tourist'

def files(root):
    paths=[]
    for p in sorted(root.rglob('*')):
        name=p.relative_to(root).as_posix()
        require(not p.is_symlink(),'Do not include symlinks in a distribution.')
        if p.name in ('.DS_Store','project.private.config.json'):
            continue
        require(not p.name.startswith('.') and p.name.lower() not in
                ('node_modules','__macosx','credentials.json','secrets.json','id_rsa','id_ed25519') and
                not p.name.lower().endswith(('.key','.pem','.env','.p12','.pfx','.mobileprovision','.log')),
                'Remove private files, caches and hidden files from the distribution directory.')
        if p.is_dir():
            continue
        require(p.is_file(),'Only regular files are allowed.')
        raw=p.read_bytes()
        require(not re.search(br'-----BEGIN [A-Z ]*PRIVATE KEY-----|(?i:(?:appsecret|access_token|privatekey)\\?["\x27]?\s*[:=]\s*["\x27][^\s"\x27]{12,})',raw),
                'Possible embedded credential. Review the distribution before sending it anywhere.')
        paths.append({'path':name,'size':len(raw),'sha256':digest(raw)})
    return paths

def bundle(root, items, archive):
    with zipfile.ZipFile(archive,'x',zipfile.ZIP_DEFLATED) as z:
        for row in items:
            name=row['path']
            info=zipfile.ZipInfo(name,date_time=(2020,1,1,0,0,0))
            info.create_system=3
            info.external_attr=0o100644 << 16
            z.writestr(info,(root/name).read_bytes(),compress_type=zipfile.ZIP_DEFLATED)

def verify(folder):
    folder=folder.resolve(strict=True)
    for f in ('manifest.json','wechat-game.zip'):
        require(not (folder/f).is_symlink() and (folder/f).is_file(),'Missing or linked '+f)
    meta=read(folder/'manifest.json')
    require(meta.get('schema')==1 and re.fullmatch('[a-zA-Z0-9][a-zA-Z0-9._+-]*',meta.get('version','')),
            'Unexpected manifest format.')
    proj=folder/'project'
    require(not proj.is_symlink() and proj.is_dir(),'Missing original project.')
    items=files(proj)
    appid,mode=project_info(proj)
    require(meta['mode']==mode and meta['app_fingerprint']==digest(appid.encode())[:16],'AppID changed.')
    require(items==meta['files'],'Project changed after packaging. Review and package a new candidate.')
    archive=folder/'wechat-game.zip'
    require(meta['archive_sha256']==digest(archive.read_bytes()),'ZIP changed after packaging.')
    with zipfile.ZipFile(archive) as z:
        require(z.namelist()==[f['path'] for f in items],'ZIP inventory mismatch.')
        for f in items:
            require(digest(z.read(f['path']))==f['sha256'],'ZIP file mismatch.')
    return meta, appid

def pack(a):
    src=a.project.resolve(strict=True)
    dest=a.out.absolute()
    require(not dest.exists() and not dest.is_symlink(),'Output exists. Use a new release directory.')
    require(src!=dest.resolve() and src not in dest.resolve().parents,'Keep outputs outside the input.')
    require(re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9._+-]*',a.version),'Use a version identifier without whitespace.')
    require(bool(a.repo)==bool(a.tag or a.commit),'Supply a repo and one revision, or omit both for a standalone export.')
    require(not a.remote or a.repo,'Remote verification needs a Git checkout.')
    sha=revision(a.repo,a.tag,a.commit,a.remote) if a.repo else None
    entries=files(src)
    appid,mode=project_info(src)
    dest.parent.mkdir(parents=True,exist_ok=True)
    tmp=Path(tempfile.mkdtemp(prefix='wx-',dir=dest.parent))
    try:
        proj=tmp/'project'
        proj.mkdir()
        for f in entries:
            path=proj/f['path']
            path.parent.mkdir(parents=True,exist_ok=True)
            shutil.copyfile(src/f['path'],path)
        archive=tmp/'wechat-game.zip'
        bundle(proj,entries,archive)
        write(tmp/'manifest.json',dict(schema=1,created_utc=now(),version=a.version,
            tag=a.tag,commit=sha,remote_checked=a.remote,mode=mode,app_fingerprint=digest(appid.encode())[:16],
            archive_sha256=digest(archive.read_bytes()),files=entries))
        verify(tmp)
        tmp.rename(dest)
    finally:
        if tmp.exists():
            shutil.rmtree(tmp)
    print('Packaged and verified',mode,'project',a.version,'at',dest)

def cli_path():
    exe=os.environ.get('WX_CLI')
    candidates=[Path(exe)] if exe else [
        Path('/Applications/wechatwebdevtools.app/Contents/MacOS/cli'),
        Path.home()/'Applications/wechatwebdevtools.app/Contents/MacOS/cli',
        Path(os.environ.get('ProgramFiles(x86)','C:/Program Files (x86)'))/'Tencent/微信web开发者工具/cli.bat']
    for p in candidates:
        if p.is_file() and os.access(p, os.X_OK):
            return str(p.resolve())
    raise ValueError('Official DevTools CLI not found. Set WX_CLI to its executable.')

def invoke(cmd, seconds=120):
    # Never echo tool output: some releases print user profiles or QR data.
    try:
        r=subprocess.run([cli_path(),*cmd],stdin=subprocess.DEVNULL,capture_output=True,
            timeout=seconds,encoding='utf-8',errors='replace')
    except subprocess.TimeoutExpired:
        raise ValueError('DevTools stopped responding. Check the IDE or platform before retrying.')
    log=re.sub(r'\x1b\[[0-9;]*[A-Za-z]', '',r.stdout+'\n'+r.stderr)
    if r.returncode:
        for regex,msg in [
            (r'service port disabled|端口已关闭|安全设置.*端口','DevTools service port is disabled. The owner may enable it in Settings > Security.'),
            (r'token required|cli_token|访问令牌','CLI authorization required. Use local DevTools authorization.'),
            (r'not logged|login expired|未登录|请先登录|登录过期','Sign in using the official IDE window.'),
            (r'no permission|没有权限|无权限|不是.*开发者','Confirm the game AppID and developer role.'),
            (r'ENOENT.*\.cli','Start the installed GUI once, then check the CLI again.')]:
            if re.search(regex,log,re.I):
                raise ValueError(msg)
        raise ValueError('DevTools exited with code '+str(r.returncode)+'. Check its window before retrying.')
    return log

def valid_png(path):
    if not path.is_file() or path.is_symlink():
        return False
    data=path.read_bytes()
    if not data.startswith(b'\x89PNG\r\n\x1a\n'):
        return False
    pos=8
    image=False
    while pos+12<=len(data):
        length=int.from_bytes(data[pos:pos+4],'big')
        end=pos+8+length
        if end+4>len(data):
            return False
        kind=data[pos+4:pos+8]
        if zlib.crc32(data[pos+4:end])!=int.from_bytes(data[end:end+4],'big'):
            return False
        if pos==8:
            if kind!=b'IHDR' or length!=13 or min(int.from_bytes(data[pos+n:pos+n+4],'big') for n in (8,12))<21:
                return False
        if kind==b'IDAT' and length>0:
            image=True
        if kind==b'IEND':
            return image and not length and end+4==len(data)
        pos=end+4
    return False

def login_state():
    log=invoke(['islogin','--lang','zh'],60)
    hit=re.search(r'["\x27]?(?:login|islogin|loggedIn)["\x27]?\s*[:=]\s*(true|false)\b',log,re.I)
    if hit:
        return hit.group(1).lower()=='true'
    for line in reversed(log.strip().splitlines()):
        if line.strip() in ('true','false'):
            return line.strip()=='true'
    return None

def doctor():
    print('CLI:', cli_path(),flush=True)
    state=login_state()
    print('IDE login:',{True:'confirmed',False:'signed out',None:'unknown'}[state])
    require(state is True,'Check sign-in in the official IDE. No login QR is collected by this tool.')

def run_action(a):
    folder=a.directory.resolve(strict=True)
    meta,appid=verify(folder)
    version=meta['version']
    name=a.command
    proj=folder/'project'
    if name=='check':
        print('Verified',meta['mode'],version,'commit',meta.get('commit') or 'not linked')
        print('files:',len(meta['files']),'ZIP SHA-256:',meta['archive_sha256'])
        return
    if name=='open':
        invoke(['open','--project',str(proj),'--lang','zh'])
        print('Open request accepted. Verify the actual simulator render and console.')
        return
    require(meta['mode']=='registered','Tourist project. Rebuild from the source with the correct AppID.')
    require(os.environ.get('WX_APP_ID')==appid,'Set WX_APP_ID locally to the intended game AppID.')
    require(re.fullmatch('[a-zA-Z0-9][a-zA-Z0-9._+-]*',version),'Unexpected version.')
    if name=='upload':
        require(a.desc.strip() and not re.search(r'[\x00-\x1f]',a.desc),'Supply a single-line release note.')
        require(not (folder/'upload.json').exists(),'Upload already acknowledged. Check Version Management.')
        require(not (folder/'upload-pending.json').exists(),'A previous upload is unconfirmed. Reconcile it in Version Management first.')
    require(login_state() is True,'Check sign-in in the IDE. No code was sent.')
    require(verify(folder)==(meta,appid),'Candidate changed while checking login.')
    public={'action':name,'version':version,'commit':meta.get('commit'),'archive_sha256':meta['archive_sha256'],
            'app_fingerprint':meta['app_fingerprint'],'started_utc':now()}
    evidence=folder/'private'
    require(not evidence.is_symlink(),'Unexpected link in evidence folder.')
    evidence.mkdir(mode=0o700,exist_ok=True)
    work=Path(tempfile.mkdtemp(prefix=name+'-',dir=evidence))
    info=work/'info.json'
    cmd=[name,'--project',str(proj),'--info-output',str(info),'--lang','zh']
    if name=='preview':
        qr=work/'preview.png'
        cmd+=['--qr-format','image','--qr-output',str(qr)]
    else:
        cmd+=['--version',version,'--desc',a.desc]
        # Leave a marker on ambiguous failure rather than submitting twice.
        write(folder/'upload-pending.json',public)
    invoke(cmd,300)
    require(info.is_file() and not info.is_symlink() and info.stat().st_size>1,'Missing CLI receipt. Inspect DevTools before retrying.')
    result=read(info)
    require(isinstance(result,dict) and bool(result) and all(result.get(k,0) in (0,'0') for k in ('errCode','errcode','errorCode'))
            and not result.get('error') and result.get('success') is not False and result.get('ok') is not False,
            'Unrecognized CLI receipt. Confirm the outcome in DevTools.')
    public.update(finished_utc=now(),receipt_sha256=digest(info.read_bytes()))
    if name=='preview':
        require(valid_png(qr),'No PNG QR received. Inspect DevTools.')
        write(work/'preview.json',public)
        print('Native preview QR, for authorized testers:',qr)
    else:
        write(folder/'upload.json',public)
        (folder/'upload-pending.json').unlink()
        print('CLI upload acknowledged. Confirm the development version in MP. Review and publication are separate.')

def main():
    os.umask(0o077)
    p=argparse.ArgumentParser(description=__doc__)
    sub=p.add_subparsers(dest='command',required=True)
    q=sub.add_parser('pack',help='Create a new local candidate from an already built native project.')
    q.add_argument('project',type=Path)
    q.add_argument('--out',type=Path,required=True)
    q.add_argument('--version',required=True)
    q.add_argument('--repo',type=Path)
    pin=q.add_mutually_exclusive_group()
    pin.add_argument('--tag',help='Pin the exact Git tag.')
    pin.add_argument('--commit',help='Pin a full Git commit instead, e.g. for changes after a tag.')
    q.add_argument('--remote',action='store_true',help='Check origin tag, or origin/main for a commit, read-only.')
    sub.add_parser('doctor',help='Read the official CLI login status without changing any security setting.')
    for name,text in [('check','Verify the candidate, including ZIP contents.'),('open','Open in DevTools.'),
                      ('preview','Send a native preview request to WeChat.'),
                      ('upload','Send the pinned version to WeChat once. Does not submit to review.')]:
        q=sub.add_parser(name,help=text)
        q.add_argument('directory',type=Path)
        if name=='upload':
            q.add_argument('--desc',required=True)
    a=p.parse_args()
    if a.command=='pack':
        pack(a)
    elif a.command=='doctor':
        doctor()
    else:
        run_action(a)

if __name__=='__main__':
    try:
        main()
    except (ValueError,OSError,TypeError,KeyError,AttributeError,zipfile.BadZipFile,subprocess.TimeoutExpired) as err:
        print('STOP:',str(err),file=sys.stderr)
        sys.exit(2)
