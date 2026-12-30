// The DevTools package and the phone preview must run the same game.
import {build} from 'esbuild';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

export const touristOrigin='https://crazy-bottle-flip.pages.dev';
export async function wechatGame(origin){
  const result=await build({
    absWorkingDir:fileURLToPath(new URL('../',import.meta.url)),
    entryPoints:['wechat/game.js'],write:false,bundle:true,
    define:{__WX_API_ORIGIN__:JSON.stringify(origin)},
    format:'iife',platform:'browser',target:'es2018',charset:'utf8',legalComments:'none'
  });
  return result.outputFiles[0].text;
}
export async function wechatPreview(game){
  const html=await readFile(new URL('../wechat/preview.html',import.meta.url),'utf8');
  const slot='/*WX_RUNTIME*/';
  if(html.split(slot).length!==2)throw Error('Expected one game script placeholder');
  return html.replace(slot,()=>game.replace(/<\/script>/gi,'<\\/script>'));
}
