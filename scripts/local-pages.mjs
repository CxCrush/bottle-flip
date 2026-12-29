// Local Worker and disposable D1 shared by development and the API tests.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

const file = path => fileURLToPath(new URL("../" + path, import.meta.url));

export async function startLocal(port = 0, adminKey = process.env.LOCAL_ADMIN_KEY) {
  const worker = new Miniflare(convertV4MiniflareOptions({
    cf: false, host: "127.0.0.1", port, modules: true,
    scriptPath: file("dist/_worker.js"),
    bindings: adminKey ? {ADMIN_KEY:adminKey} : {},
    compatibilityDate: "2026-11-01", d1Databases: ["DB"]
  }));
  try {
    const db = await worker.getD1Database("DB");
    const schema = readFileSync(file("schema.sql"), "utf8").replace(/--.*$/gm, "");
    const statements = schema.split(";").map(s => s.trim()).filter(Boolean);
    await db.batch(statements.map(query => db.prepare(query)));
    const url = (await worker.ready).href;
    return {worker, db, url};
  } catch (error) {
    await worker.dispose();
    throw error;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {worker, url} = await startLocal(Number(process.env.PORT || 8788));
  console.log("本地试玩 " + url);
  console.log("使用独立的临时数据库，按 Ctrl+C 停止服务。");
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => worker.dispose());
  }
}
