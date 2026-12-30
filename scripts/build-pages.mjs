// Build only. No publication or access to a local WeChat project is needed.
import { build } from "esbuild";
import { touristOrigin, wechatGame, wechatPreview } from "./wechat-bundle.mjs";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Script } from "node:vm";

const root=dirname(dirname(fileURLToPath(import.meta.url)));
const destination=resolve(process.argv[2] || join(root,"dist"));
mkdirSync(destination,{recursive:true});
const files=readdirSync(destination);
if (files.some(file=>!["index.html","_worker.js"].includes(file))) {
  throw new Error("Choose a separate build directory to keep unrelated files out of the Pages upload.");
}
const output=join(destination,"_worker.js");
// Always use the portable bundle. Never copy a private AppID or developer
// configuration into the public preview, even on a registered developer Mac.
const preview=await wechatPreview(await wechatGame(touristOrigin));
await build({
  absWorkingDir:root,entryPoints:["src/worker.js"],outfile:output,bundle:true,
  loader:{".html":"text",".css":"text"},define:{__WECHAT_PREVIEW__:JSON.stringify(preview)},
  format:"esm",platform:"browser",target:"es2022",charset:"utf8"
});
// The Pages entry point must be named _worker.js, but is a standalone ES module.
const {default:worker}=await import("data:text/javascript;base64,"+readFileSync(output).toString("base64"));
const response=await worker.fetch(new Request("https://crazy-bottle-flip.pages.dev/"),{});
if (!response.ok) throw Error("Homepage could not be built");
const html=await response.text();
if (/(?:src|href)="\.\/src\//.test(html)) {
  throw Error("A game file is still referenced externally.");
}
for(const block of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Script(block[1]);
const touch=await worker.fetch(new Request("https://crazy-bottle-flip.pages.dev/wechat"),{});
if(!touch.ok||await touch.text()!==preview)throw Error("WeChat preview does not match the native bundle");
for(const block of preview.matchAll(/<script>([\s\S]*?)<\/script>/g))new Script(block[1]);
writeFileSync(join(destination,"index.html"),html);
console.log("Pages build ready in "+destination);
