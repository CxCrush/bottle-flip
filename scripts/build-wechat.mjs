// A native mini-game entry, built separately from the Cloudflare payload.
import {build} from 'esbuild';
import {mkdir,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
const out=resolve(process.argv[2]||join(root,'dist-wechat'));
if(out===root||out===join(root,'dist'))throw Error('Choose a separate directory for the mini game');
const appid=process.env.WX_APP_ID||'touristappid';
if(appid!=='touristappid'&&!/^wx[0-9a-fA-F]{16}$/.test(appid))throw Error('Check WX_APP_ID');
await mkdir(out,{recursive:true});
await build({
  entryPoints:[join(root,'wechat/game.js')],outfile:join(out,'game.js'),
  bundle:true,format:'iife',platform:'browser',target:'es2018',charset:'utf8',legalComments:'none'
});
const save=(name,data)=>writeFile(join(out,name),JSON.stringify(data,null,2)+'\n');
await save('game.json',{deviceOrientation:'portrait',showStatusBar:false});
await save('project.config.json',{
  appid,projectname:'bottle-flip',description:'疯狂立水瓶 · 单人体验版',compileType:'game',
  setting:{es6:true,minified:false,urlCheck:true},packOptions:{ignore:[],include:[]}
});
console.log('微信小游戏本地工程已构建于 '+out);
