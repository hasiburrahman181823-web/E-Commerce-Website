import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL(".", import.meta.url));
const read = (file, encoding) => readFile(join(root, file), encoding);
const mime = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml" };

export async function collectAssets() {
  const assets = Object.create(null);
  for (const file of await readdir(join(root, "public"), { withFileTypes: true })) {
    if (!file.isFile()) continue;
    const type = mime[file.name.split(".").at(-1)];
    if (type) assets[`/${file.name}`] = [`${type}; charset=utf-8`, await read(`public/${file.name}`, "utf8")];
  }
  assets["/"] = assets["/index.html"];
  assets["/admin"] = assets["/index.html"];
  assets["/admin/"] = assets["/index.html"];
  assets["/admin/setup"] = assets["/index.html"];
  assets["/payment"] = assets["/index.html"];
  assets["/catalog.js"] = ["text/javascript; charset=utf-8", await read("catalog.mjs", "utf8")];
  for (const file of await readdir(join(root, "public", "media"))) {
    if (file.endsWith(".webp")) assets[`/media/${file}`] = ["image/webp", (await read(`public/media/${file}`)).toString("base64"), true];
  }
  return assets;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const assets = await collectAssets();
  const catalog = await read("catalog.mjs", "utf8");
  const payments = await read("payments.mjs", "utf8");
  const server = (await read("server.mjs", "utf8")).replace(/^import[^\n]*\n/gm, "");
  await mkdir(join(root, "dist", "server"), { recursive: true });
  await mkdir(join(root, "dist", ".openai"), { recursive: true });
  await writeFile(join(root, "dist", "server", "index.js"), `${catalog}\n${payments}\n${server}\nexport default createHandler(${JSON.stringify(assets)});\n`);
  await writeFile(join(root, "dist", ".openai", "hosting.json"), await read(".openai/hosting.json"));
  console.log(`Built WearTime with ${Object.keys(assets).length} asset routes.`);
}
