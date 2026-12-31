#!/usr/bin/env python3
"""Build and exercise CxCrush/bottle-flip from one trusted Git revision.
Creates only local artifacts. Never launches the IDE or uploads a project.
"""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit

sys.dont_write_bytecode=True
from release import git, now, pack, read, require, revision, verify, write

SCRIPTS=Path(__file__).resolve().parent

def profile_env(name):
    appid=os.environ.get('WX_APP_ID','').strip()
    origin=os.environ.get('WX_API_ORIGIN','').strip().rstrip('/')
    if name=='tourist':
        return {'WX_APP_ID':''}
    require(re.fullmatch(r'wx[0-9a-fA-F]{16}',appid),
            'Set the intended registered WX_APP_ID in the local environment.')
    if name=='offline':
        return {'WX_APP_ID':appid,'WX_API_ORIGIN':''}
    u=urlsplit(origin)
    require(u.scheme=='https' and u.hostname and '.' in u.hostname and u.username is None
            and not u.path and not u.query and not u.fragment and not re.fullmatch('[0-9.]+',u.hostname)
            and origin=='https://'+u.netloc and u.port in (None,443),
            'Set WX_API_ORIGIN to the approved HTTPS domain, without a path, credentials or query.')
    return {'WX_APP_ID':appid,'WX_API_ORIGIN':origin}

def run(args,repo,env,step,timeout=300):
    print(step, flush=True)
    r=subprocess.run([str(p) for p in args],cwd=repo,env=env,capture_output=True,
        timeout=timeout,encoding='utf-8',errors='replace')
    # Avoid retaining npm logs, test player records or build configuration in the release folder.
    if r.returncode:
        tail='\n'.join(s[:240] for s in (r.stderr+'\n'+r.stdout).splitlines()[-18:]
            if not re.search('token|authorization|secret|bearer|://[^/]+@|wx[a-f0-9]{16}|playerId',s,re.I))
        raise ValueError(step+' failed. Inspect in a trusted checkout.\n'+tail)
    return r.stdout

def main():
    os.umask(0o077)
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--repo',required=True,type=Path,help='Trusted bottle-flip Git repository (Node 24+, npm, git).')
    pin=p.add_mutually_exclusive_group(required=True)
    pin.add_argument('--tag',help='Exact existing Git tag. The build never creates or moves tags.')
    pin.add_argument('--commit',help='Full commit hash for a post-tag candidate.')
    p.add_argument('--remote',action='store_true',help='Also require the same remote tag or origin/main for --commit.')
    p.add_argument('--version',required=True,help='Version to record for DevTools upload.')
    p.add_argument('--out',required=True,type=Path,help='New private release directory outside the source tree.')
    p.add_argument('--profile',choices=('tourist','offline','online'),required=True,
        help='tourist has a test endpoint, offline uses a real AppID only, online also needs an approved WX_API_ORIGIN.')
    a=p.parse_args()
    settings=profile_env(a.profile)
    repo=a.repo.resolve(strict=True)
    out=a.out.absolute()
    require(not out.exists() and not out.is_symlink(),'Use a new destination for this release.')
    require(repo not in out.resolve().parents,'Keep candidates outside the source tree.')
    require(re.fullmatch('[a-zA-Z0-9][a-zA-Z0-9._+-]*',a.version),'Invalid version.')
    if a.tag:
        git(repo,'check-ref-format','refs/tags/'+a.tag)
        sha=git(repo,'rev-parse','--verify','refs/tags/'+a.tag+'^{commit}')
    else:
        require(re.fullmatch(r'[a-f0-9]{40}|[a-f0-9]{64}',a.commit),'Use the full commit hash.')
        sha=git(repo,'rev-parse','--verify',a.commit+'^{commit}')
        require(sha==a.commit,'Not a commit hash.')
    node=shutil.which('node')
    npm=shutil.which('npm')
    require(node and npm,'Install Node.js 24+ and npm first.')
    env={k:v for k,v in os.environ.items() if not k.upper().startswith(('WX_','WECHAT_'))}
    env.update(CI='1',WRANGLER_SEND_METRICS='false')
    node_version=run([node,'--version'],repo,env,'Check Node.js').strip()
    require(int(node_version.lstrip('v').split('.')[0])>=24,'Node 24+ is needed.')
    scratch=Path(tempfile.mkdtemp(prefix='bottle-release-')).resolve()
    tree=scratch/'src'
    env.setdefault('npm_config_cache',str(scratch/'npm-cache'))
    attached=False
    try:
        git(repo,'worktree','add','--detach',str(tree),sha)
        attached=True
        revision(tree,a.tag,a.commit,a.remote)
        require(read(tree/'package.json').get('name')=='bottle-flip'
                and all((tree/f).is_file() for f in ('scripts/build-wechat.mjs','wechat/play.js','tests/mini.test.cjs')),
                'This script is for bottle-flip only. For other games use release.py pack.')
        run([npm,'ci','--include=dev','--no-fund','--no-audit','--prefer-offline'],tree,env,'Install locked dependencies',600)
        summary=run([npm,'test'],tree,env,'Run regression tests')
        matches=re.findall(r'(?:^|\s)pass\s+(\d+)\s*$',summary,re.M)
        target=scratch/'native'
        run([node,'scripts/build-wechat.mjs',target],tree,{**env,**settings},'Build '+a.profile+' game')
        cfg=read(target/'project.config.json')
        require(cfg['appid']==(settings['WX_APP_ID'] or 'touristappid'),'Unexpected build AppID.')
        run([node,'--check',target/'game.js'],tree,env,'Parse game.js')
        result=run([node,SCRIPTS/'smoke_bottle.cjs',target,tree],tree,env,'Play through the built game using the wx shim')
        smoke=json.loads(result.strip().splitlines()[-1])
        require(smoke.get('stages')==20 and smoke.get('reloaded') and smoke.get('requests')==0,'Unexpected gameplay result.')
        a.project=target
        a.repo=tree
        pack(a)
        meta,_=verify(out)
        evidence=dict(created_utc=now(),version=meta['version'],commit=sha,profile=a.profile,node=node_version,
            archive_sha256=meta['archive_sha256'],tests='passed',passed=int(matches[-1]) if matches else None,
            simulation=smoke,device_tested=False)
        write(out/'build-evidence.json',evidence)
        print(json.dumps(evidence,ensure_ascii=False))
    finally:
        # Never force-remove a worktree. Preserve unexpected changes for inspection.
        if attached:
            try:
                git(repo,'worktree','remove',str(tree))
            except Exception:
                print('Inspect isolated worktree before cleanup:',tree,file=sys.stderr)
                raise
        if not tree.exists():
            shutil.rmtree(scratch)

if __name__=='__main__':
    try:
        main()
    except (OSError,ValueError,TypeError,KeyError,IndexError,subprocess.TimeoutExpired) as e:
        print('STOP:',str(e),file=sys.stderr)
        sys.exit(2)
