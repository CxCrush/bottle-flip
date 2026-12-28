// Run with Node 22+ and esbuild on PATH. This builds only, without publishing.
import { execFileSync } from "node:child_process";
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
execFileSync("esbuild",["src/worker.js","--bundle","--loader:.html=text","--loader:.css=text",
  "--format=esm","--platform=browser","--target=es2022","--charset=utf8","--outfile="+output],
  {cwd:root,stdio:"inherit"});
// The Pages entry point must be named _worker.js, but is a standalone ES module.
const {default:worker}=await import("data:text/javascript;base64,"+readFileSync(output).toString("base64"));
const response=await worker.fetch(new Request("https://crazy-bottle-flip.pages.dev/"),{});
if (!response.ok) throw Error("Homepage could not be built");
const html=await response.text();
if (html.includes('src="./src/race-') || html.includes('href="./src/race.css"')) {
  throw Error("A race file is still referenced externally.");
}
for(const block of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Script(block[1]);
writeFileSync(join(destination,"index.html"),html);
console.log("Pages build ready in "+destination);
