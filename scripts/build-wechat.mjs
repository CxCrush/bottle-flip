// A native mini-game entry, built separately from the Cloudflare payload.
import {touristOrigin,wechatGame,wechatPreview} from './wechat-bundle.mjs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
const out=resolve(process.argv[2]||join(root,'dist-wechat'));
if(out===root||out===join(root,'dist'))throw Error('Choose a separate directory for the mini game');
// Preserve an AppID selected in DevTools when rebuilding the same project.
// An explicit empty WX_APP_ID always requests a portable tourist package.
let appid=process.env.WX_APP_ID;
if(appid===undefined){
  try{
    const config=JSON.parse(await readFile(join(out,'project.config.json'),'utf8'));
    if(config.compileType==='game'&&config.projectname==='bottle-flip')appid=config.appid;
  }catch(e){if(e.code!=='ENOENT')throw e}
}
appid=appid||'touristappid';
if(appid!=='touristappid'&&!/^wx[0-9a-fA-F]{16}$/.test(appid))throw Error('Check WX_APP_ID');
// The tourist package offers an opt-in test against the existing game.
// A registered app must explicitly supply its approved HTTPS request origin.
const fallback=appid==='touristappid'?touristOrigin:'';
const origin=(process.env.WX_API_ORIGIN??fallback).trim().replace(/\/$/,'');
if(origin){
  const u=new URL(origin);
  if(u.protocol!=='https:'||origin!==u.origin||!u.hostname.includes('.')||/^[\d.]+$/.test(u.hostname))
    throw Error('WX_API_ORIGIN must be an approved HTTPS origin without a path');
}
await mkdir(out,{recursive:true});
const game=await wechatGame(origin);
await writeFile(join(out,'game.js'),game);
const save=(name,data)=>writeFile(join(out,name),JSON.stringify(data,null,2)+'\n');
await save('game.json',{deviceOrientation:'portrait',showStatusBar:false});
await save('project.config.json',{
  appid,projectname:'bottle-flip',description:'疯狂立水瓶 · 经典 20 关 · 极限追旋',compileType:'game',
  setting:{es6:true,minified:false,urlCheck:true},packOptions:{ignore:[],include:[]}
});
console.log('微信小游戏本地工程已构建于 '+out);

// The standalone preview runs the exact native bundle with a small Canvas
// adapter. Keep it out of both the WeChat package and the Pages directory.
if(!process.argv[2]){
  const preview=join(root,'dist-wechat-preview.html');
  await writeFile(preview,await wechatPreview(game));
  console.log('微信小游戏离线触控预览已生成于 '+preview);
}
