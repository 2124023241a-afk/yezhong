import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const INDEX_BODY = "<!doctype html><title>SPA</title>";
const JS_BODY = "console.log('asset');\n";
const ALPHA_BODY = "/* alpha */\n" + "0123456789abcdef".repeat(16384) + "\n";
const BETA_BODY = "/* beta */\n" + "beta-payload".repeat(2048) + "\n";
const GAMMA_BODY = "/* gamma */\n" + "gamma-payload".repeat(512) + "\n";

const HTML_ACCEPT = { Accept: "text/html,application/xhtml+xml" };
const JSON_ACCEPT = { Accept: "application/json" };

let child = null;
let staticRoot = "";
let baseUrl = "";

function getFreePort() {
  return new Promise((ok, fail) => {
    const probe = createServer();
    probe.on("error", fail);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => ok(port));
    });
  });
}

async function waitForServer() {
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`${baseUrl}/api/analytics`);
      if (res.status) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("static server did not start");
}

before(async () => {
  staticRoot = mkdtempSync(join(tmpdir(), "static-root-"));
  mkdirSync(join(staticRoot, "assets"), { recursive: true });
  writeFileSync(join(staticRoot, "index.html"), INDEX_BODY);
  writeFileSync(join(staticRoot, "assets", "app.js"), JS_BODY);
  writeFileSync(join(staticRoot, "assets", "alpha.js"), ALPHA_BODY);
  writeFileSync(join(staticRoot, "assets", "beta.js"), BETA_BODY);
  writeFileSync(join(staticRoot, "assets", "gamma.js"), GAMMA_BODY);

  const port = await getFreePort();
  baseUrl = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ["server.cjs"], {
    cwd: ROOT,
    stdio: "ignore",
    windowsHide: true,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      STATIC_ROOT: staticRoot,
      CREEM_API_KEY: "static-test-key",
      CREEM_PRODUCT_IDS: "static-test-product",
      CREEM_TOKEN_PRODUCT_IDS: "static-test-token",
    },
  });
  await waitForServer();
});

after(() => {
  child?.kill();
  if (staticRoot) rmSync(staticRoot, { recursive: true, force: true });
});

test("serves existing assets with correct type, length, and caching", async () => {
  const res = await fetch(`${baseUrl}/assets/app.js`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "text/javascript");
  assert.equal(res.headers.get("content-length"), String(Buffer.byteLength(JS_BODY)));
  assert.equal(res.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(await res.text(), JS_BODY);
});

test("missing script assets return 404 instead of the SPA shell", async () => {
  const res = await fetch(`${baseUrl}/assets/missing.js`, {
    headers: { Accept: "text/html,application/xhtml+xml" },
  });
  assert.equal(res.status, 404);
  assert.notEqual(await res.text(), INDEX_BODY);
});

test("extension-less navigation requests fall back to index.html", async () => {
  const res = await fetch(`${baseUrl}/invoice/list`, {
    headers: { Accept: "text/html,application/xhtml+xml" },
  });
  assert.equal(res.status, 200);
  assert.equal(await res.text(), INDEX_BODY);
  assert.equal(res.headers.get("cache-control"), "no-cache");
});

test("non-navigation misses return 404", async () => {
  const res = await fetch(`${baseUrl}/invoice/list`, { headers: { Accept: "application/json" } });
  assert.equal(res.status, 404);
});

test("HEAD returns headers without a body", async () => {
  const res = await fetch(`${baseUrl}/assets/app.js`, { method: "HEAD" });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-length"), String(Buffer.byteLength(JS_BODY)));
  assert.equal(await res.text(), "");
});

test("encoded path traversal is rejected", async () => {
  const res = await fetch(`${baseUrl}/assets/%2e%2e%2f%2e%2e%2fpackage.json`);
  assert.equal(res.status, 403);
});

test("unknown api routes return a json 404", async () => {
  const res = await fetch(`${baseUrl}/api/does-not-exist`);
  assert.equal(res.status, 404);
  assert.match(res.headers.get("content-type") || "", /application\/json/);
});

// The static handler resolves paths with async fs.stat calls and pipes files
// through individual read streams. These regression tests keep concurrent
// requests from sharing state: no crossed status codes, headers, or bodies.

test("parallel asset requests keep every body and length isolated", async () => {
  const files = [
    { path: "/assets/app.js", body: JS_BODY },
    { path: "/assets/alpha.js", body: ALPHA_BODY },
    { path: "/assets/beta.js", body: BETA_BODY },
    { path: "/assets/gamma.js", body: GAMMA_BODY },
  ];
  const jobs = Array.from({ length: files.length * 12 }, (_, index) => files[index % files.length]);

  await Promise.all(
    jobs.map(async (file) => {
      const res = await fetch(`${baseUrl}${file.path}`);
      assert.equal(res.status, 200, `${file.path} status`);
      assert.equal(res.headers.get("content-type"), "text/javascript", `${file.path} type`);
      assert.equal(
        res.headers.get("content-length"),
        String(Buffer.byteLength(file.body)),
        `${file.path} length`,
      );
      const text = await res.text();
      assert.ok(text === file.body, `${file.path} body was mixed with another response`);
    }),
  );
});

test("parallel mixed requests do not cross status or body", async () => {
  const plans = [
    {
      label: "hashed asset",
      url: "/assets/alpha.js",
      status: 200,
      read: async (res) => assert.ok((await res.text()) === ALPHA_BODY, "alpha body"),
    },
    {
      label: "small asset",
      url: "/assets/beta.js",
      status: 200,
      read: async (res) => assert.ok((await res.text()) === BETA_BODY, "beta body"),
    },
    {
      label: "spa fallback",
      url: "/invoice/list",
      status: 200,
      headers: HTML_ACCEPT,
      read: async (res) => assert.equal(await res.text(), INDEX_BODY),
    },
    {
      label: "non-navigation miss",
      url: "/invoice/list",
      status: 404,
      headers: JSON_ACCEPT,
      read: async (res) => assert.equal(await res.text(), "Not Found"),
    },
    {
      label: "missing asset",
      url: "/assets/missing.js",
      status: 404,
      headers: HTML_ACCEPT,
      read: async (res) => assert.equal(await res.text(), "Not Found"),
    },
    {
      label: "unknown api route",
      url: "/api/does-not-exist",
      status: 404,
      read: async (res) => {
        assert.match(res.headers.get("content-type") || "", /application\/json/);
        assert.equal((await res.json()).ok, false);
      },
    },
  ];
  const jobs = Array.from({ length: plans.length * 10 }, (_, index) => plans[index % plans.length]);

  await Promise.all(
    jobs.map(async (plan) => {
      const res = await fetch(`${baseUrl}${plan.url}`, { headers: plan.headers });
      assert.equal(res.status, plan.status, `${plan.label} status`);
      await plan.read(res);
    }),
  );
});

test("parallel HEAD and GET on one large asset stay consistent", async () => {
  const expectedLength = String(Buffer.byteLength(ALPHA_BODY));
  const jobs = [];

  for (let i = 0; i < 20; i++) {
    jobs.push(
      fetch(`${baseUrl}/assets/alpha.js`, { method: "HEAD" }).then(async (res) => {
        assert.equal(res.status, 200);
        assert.equal(res.headers.get("content-length"), expectedLength);
        assert.equal(await res.text(), "");
      }),
    );
    jobs.push(
      fetch(`${baseUrl}/assets/alpha.js`).then(async (res) => {
        assert.equal(res.status, 200);
        assert.equal(res.headers.get("content-length"), expectedLength);
        assert.ok((await res.text()) === ALPHA_BODY, "GET body was truncated or mixed");
      }),
    );
  }

  await Promise.all(jobs);
});

test("repeated concurrent cache validations keep immutable headers", async () => {
  const jobs = Array.from({ length: 24 }, () =>
    fetch(`${baseUrl}/assets/gamma.js`).then(async (res) => {
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("cache-control"), "public, max-age=31536000, immutable");
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.ok((await res.text()) === GAMMA_BODY);
    }),
  );

  await Promise.all(jobs);
});
