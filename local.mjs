import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { createHandler } from "./server.mjs";
import { collectAssets } from "./build.mjs";

export async function openDatabase(filename = ":memory:") {
  const raw = new DatabaseSync(filename);
  raw.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;");
  const journal = new URL("./drizzle/meta/_journal.json", import.meta.url);
  const { entries } = JSON.parse(await readFile(journal, "utf8"));
  raw.exec("CREATE TABLE IF NOT EXISTS local_migrations (tag TEXT PRIMARY KEY)");
  const applied = raw.prepare("SELECT tag FROM local_migrations WHERE tag=?");
  for (const { tag } of entries) {
    if (applied.get(tag)) continue;
    const sql = await readFile(new URL(`./drizzle/${tag}.sql`, import.meta.url), "utf8");
    raw.exec("BEGIN IMMEDIATE");
    try {
      raw.exec(sql);
      raw.prepare("INSERT INTO local_migrations VALUES (?)").run(tag);
      raw.exec("COMMIT");
    } catch (error) {
      raw.exec("ROLLBACK");
      throw error;
    }
  }

  const prepare = sql => ({
    bind(...args) {
      return {
        first: async () => raw.prepare(sql).get(...args) || null,
        all: async () => ({ results: raw.prepare(sql).all(...args) }),
        run: async () => ({ meta: raw.prepare(sql).run(...args) }),
        sync: () => ({ meta: raw.prepare(sql).run(...args) }),
      };
    },
  });
  return {
    prepare,
    async batch(items) {
      raw.exec("BEGIN IMMEDIATE");
      try {
        const results = items.map(item => item.sync());
        raw.exec("COMMIT");
        return results;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
    close: () => raw.close(),
  };
}

async function localSecret(name) {
  const file = new URL(`./.data/${name}`, import.meta.url);
  try { return (await readFile(file, "utf8")).trim(); }
  catch (error) {
    if (error.code !== "ENOENT") throw error;
    const token = randomBytes(32).toString("hex");
    await writeFile(file, token + "\n", { mode: 0o600, flag: "wx" }).catch(error => {
      if (error.code !== "EEXIST") throw error;
    });
    return (await readFile(file, "utf8")).trim();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT || 8787);
  await mkdir(new URL("./.data/", import.meta.url), { recursive: true });
  const db = await openDatabase(fileURLToPath(new URL("./.data/store.sqlite", import.meta.url)));
  const uploads = new URL("./.data/uploads/", import.meta.url);
  await mkdir(uploads, { recursive: true });
  const mediaFiles = {
    async put(key, bytes, { httpMetadata }) {
      await writeFile(new URL(key, uploads), bytes);
      await writeFile(new URL(`${key}.meta`, uploads), JSON.stringify(httpMetadata));
    },
    async get(key) {
      try {
        const body = await readFile(new URL(key, uploads));
        return { body, httpMetadata: JSON.parse(await readFile(new URL(`${key}.meta`, uploads), "utf8")) };
      } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
      }
    },
    async head(key) { return this.get(key); },
  };
  const env = {
    DB: db,
    MEDIA: mediaFiles,
    WEARTIME_PASSWORD_PEPPER: process.env.WEARTIME_PASSWORD_PEPPER || await localSecret("password-pepper"),
    WEARTIME_SETUP_CODE: process.env.WEARTIME_SETUP_CODE || await localSecret("setup-code"),
    WEARTIME_SETTINGS_KEY: process.env.WEARTIME_SETTINGS_KEY || await localSecret("settings-key"),
  };
  const worker = createHandler(await collectAssets());
  const origin = `http://127.0.0.1:${port}`;
  const server = createServer(async (incoming, outgoing) => {
    try {
      const url = new URL(incoming.url, origin);
      if (url.origin !== origin) {
        outgoing.writeHead(400).end();
        return;
      }
      const method = incoming.method;
      const request = new Request(url, {
        method, headers: incoming.headers,
        ...(["GET", "HEAD"].includes(method) ? {} : { body: Readable.toWeb(incoming), duplex: "half" }),
      });
      const response = await worker.fetch(request, env);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
      else outgoing.end();
    } catch {
      if (!outgoing.headersSent) outgoing.writeHead(500);
      outgoing.end();
    }
  });
  server.listen(port, "127.0.0.1", () => {
    console.log(`WearTime store  ${origin}`);
    console.log(`Store admin     ${origin}/admin`);
    console.log("Initial admin setup code file: .data/setup-code");
  });
}
