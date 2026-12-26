import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  LICENSE_MAX_BODY_BYTES,
  createRateLimiter as createLicenseLimiter,
  parseJsonBody as parseLicenseBody,
  processLicense,
} from "./server/core/license-core.mjs";
import {
  METADATA_MAX_BODY_BYTES,
  createRateLimiter as createMetadataLimiter,
  metadataConfigured,
  parseJsonBody as parseMetadataBody,
  processMetadataRequest,
} from "./server/core/metadata-core.mjs";
import {
  ANALYTICS_MAX_BODY_BYTES,
  createRateLimiter as createAnalyticsLimiter,
  analyticsConfigured,
  parseJsonBody as parseAnalyticsBody,
  processAnalyticsRequest,
} from "./server/core/analytics-core.mjs";
import {
  SHARED_FILES_MAX_BODY_BYTES,
  createRateLimiter as createSharedFilesLimiter,
  parseJsonBody as parseSharedFilesBody,
  processSharedFilesRequest,
  sharedFilesConfigured,
} from "./server/core/shared-files-core.mjs";

interface SiteMetadata {
  url: string;
  supportEmail: string;
}

// `.env` is the documented source of truth locally and inside Docker, but Vite
// never copies env-file values into process.env while evaluating this config.
// Reading through loadEnv keeps the built canonical/OG/sitemap URLs and the
// security.txt contact aligned with what check-env.cjs validated; a real
// process env (deploy dashboard) still wins.
function resolveSiteMetadata(mode: string): SiteMetadata {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  return {
    url: (env.VITE_SITE_URL || "https://YOUR_DOMAIN").replace(/\/+$/, ""),
    supportEmail: env.VITE_SUPPORT_EMAIL || "",
  };
}

function ocrAssetPlugin(): Plugin {
  const root = process.cwd();
  const fileMap: [string, string][] = [
    ["node_modules/tesseract.js/dist/worker.min.js", "ocr/worker.min.js"],
    ["node_modules/pdfjs-dist/build/pdf.worker.min.mjs", "ocr/pdf.worker.min.mjs"],
    ["node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "ocr/lang/eng.traineddata.gz"],
    ["node_modules/@tesseract.js-data/chi_sim/4.0.0_best_int/chi_sim.traineddata.gz", "ocr/lang/chi_sim.traineddata.gz"],
    ["node_modules/@tesseract.js-data/jpn/4.0.0_best_int/jpn.traineddata.gz", "ocr/lang/jpn.traineddata.gz"],
    ["node_modules/@tesseract.js-data/jpn_vert/4.0.0_best_int/jpn_vert.traineddata.gz", "ocr/lang/jpn_vert.traineddata.gz"],
  ];
  return {
    name: "ocr-assets",
    configureServer(server) {
      server.middlewares.use("/ocr", (req, res, next) => {
        const pathname = req.url ? decodeURIComponent(req.url.split("?")[0]) : "";
        if (pathname.includes("..")) {
          res.statusCode = 403;
          res.end("Forbidden");
          return;
        }
        let source = "";
        if (pathname === "/worker.min.js") {
          source = "node_modules/tesseract.js/dist/worker.min.js";
        } else if (pathname === "/pdf.worker.min.mjs") {
          source = "node_modules/pdfjs-dist/build/pdf.worker.min.mjs";
        } else if (pathname.startsWith("/core/")) {
          source = "node_modules/tesseract.js-core/" + pathname.slice("/core/".length);
        } else if (pathname.startsWith("/lang/")) {
          const lang = pathname.slice("/lang/".length).replace(/\.traineddata\.gz$/, "");
          source = `node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`;
        }
        if (!source) {
          next();
          return;
        }
        const target = path.resolve(root, source);
        if (!target.startsWith(root + path.sep)) {
          res.statusCode = 403;
          res.end("Forbidden");
          return;
        }
        const ext = path.extname(target);
        const type = ext === ".wasm" ? "application/wasm"
          : ext === ".js" || ext === ".mjs" ? "text/javascript"
            : ext === ".gz" ? "application/gzip"
              : "application/octet-stream";
        readFile(target).then((data) => {
          res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" });
          res.end(data);
        }).catch(() => {
          res.statusCode = 404;
          res.end("Not Found");
        });
      });
    },
    async generateBundle() {
      const coreDir = path.resolve(root, "node_modules/tesseract.js-core");
      const coreFiles = (await readdir(coreDir)).filter(
        (f) =>
          f.startsWith("tesseract-core") &&
          f.includes("lstm") &&
          (f.endsWith(".wasm") || f.endsWith(".wasm.js"))
      );
      for (const f of coreFiles) {
        fileMap.push([`node_modules/tesseract.js-core/${f}`, `ocr/core/${f}`]);
      }
      for (const [source, output] of fileMap) {
        const data = await readFile(path.resolve(root, source));
        this.emitFile({ type: "asset", fileName: output, source: data });
      }
    },
  };
}

async function collectFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir)) {
    const full = path.join(dir, entry);
    const info = await stat(full);
    if (info.isDirectory()) out.push(...(await collectFiles(full)));
    else out.push(full);
  }
  return out;
}

function seoMetadata(site: SiteMetadata): Plugin {
  return {
    name: "seo-metadata",
    transformIndexHtml(html) {
      return html.replaceAll("%SITE_URL%", site.url);
    },
    async closeBundle() {
      const dist = path.resolve(process.cwd(), "dist");
      const targets = new Set([
        "index.html",
        "robots.txt",
        "sitemap.xml",
        ".well-known/security.txt",
      ]);
      const seoDir = path.resolve(process.cwd(), "public", "seo");
      for (const entry of await readdir(seoDir).catch(() => [])) {
        if (entry.endsWith(".html")) targets.add("seo/" + entry);
      }
      const files = (await collectFiles(dist).catch(() => []));
      for (const file of files) {
        const rel = path.relative(dist, file).split(path.sep).join("/");
        const isTarget = targets.has(rel) || /\.(js|mjs|html)$/i.test(rel);
        if (!isTarget) continue;
        const html = await readFile(file, "utf8");
        const replaced = html
          .replaceAll("%SITE_URL%", site.url)
          .replaceAll("%SUPPORT_EMAIL%", site.supportEmail)
          .replaceAll("example.com", "example.invalid");
        await writeFile(file, replaced, "utf8");
      }
    },
  };
}

const licenseLimiter = createLicenseLimiter(30);

// ビルドごとにSWのキャッシュ名を更新し、旧キャッシュ/旧HTML参照の404を防ぐ。
function swVersionPlugin(): Plugin {
  return {
    name: "sw-version",
    async closeBundle() {
      const swPath = path.resolve(process.cwd(), "dist", "sw.js");
      const content = await readFile(swPath, "utf8");
      const version = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      await writeFile(swPath, content.replaceAll("__SW_VERSION__", version), "utf8");
    },
  };
}

function licenseApiDev(): Plugin {
  return {
    name: "license-api-dev",
    configureServer(server) {
      server.middlewares.use("/api/license", async (req, res) => {
        const send = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          res.end(JSON.stringify(body));
        };

        if (req.method !== "POST") {
          send(405, { valid: false, error: "Method not allowed" });
          return;
        }

        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          if (chunks.reduce((sum, c) => sum + c.length, 0) > LICENSE_MAX_BODY_BYTES) {
            send(413, { valid: false, error: "Request body is too large" });
            return;
          }
        }
        const parsed = parseLicenseBody(Buffer.concat(chunks).toString("utf8"), LICENSE_MAX_BODY_BYTES);
        if (!parsed.ok) {
          send(parsed.status, { valid: false, error: parsed.error });
          return;
        }
        if (licenseLimiter(req.socket.remoteAddress || "unknown")) {
          send(429, { valid: false, error: "Too many license requests. Try again later." });
          return;
        }
        const result = await processLicense(parsed.body);
        send(result.status, result.json);
      });
    },
  };
}

const metadataLimiter = createMetadataLimiter(120);

function metadataApiDev(): Plugin {
  return {
    name: "metadata-api-dev",
    configureServer(server) {
      server.middlewares.use("/api/metadata", async (req, res) => {
        const send = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          res.end(JSON.stringify(body));
        };
        if (!metadataConfigured()) {
          send(200, { ok: true, disabled: true });
          return;
        }
        if (metadataLimiter(req.socket.remoteAddress || "unknown")) {
          send(429, { ok: false, error: "Too many metadata requests. Try again later." });
          return;
        }

        let body: Record<string, unknown> | null = null;
        if (req.method === "POST") {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            if (chunks.reduce((sum, c) => sum + c.length, 0) > METADATA_MAX_BODY_BYTES) {
              send(413, { ok: false, error: "Request body is too large" });
              return;
            }
          }
          const parsed = parseMetadataBody(Buffer.concat(chunks).toString("utf8"), METADATA_MAX_BODY_BYTES);
          if (!parsed.ok) {
            send(parsed.status, { ok: false, error: parsed.error });
            return;
          }
          body = parsed.body;
        }
        if (req.method !== "POST" && req.method !== "DELETE") {
          send(405, { ok: false, error: "Method not allowed" });
          return;
        }
        const url = new URL(req.url || "", "http://localhost");
        const installId = url.searchParams.get("installId") || "";
        const deleteTokenHeader = req.headers["x-metadata-delete-token"];
        const deleteToken = Array.isArray(deleteTokenHeader) ? deleteTokenHeader[0] || "" : deleteTokenHeader || "";
        const result = await processMetadataRequest({ method: req.method, body, installId, deleteToken });
        send(result.status, result.json);
      });
    },
  };
}

const analyticsLimiter = createAnalyticsLimiter(120);

function analyticsApiDev(): Plugin {
  return {
    name: "analytics-api-dev",
    configureServer(server) {
      server.middlewares.use("/api/analytics", async (req, res) => {
        const send = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          res.end(JSON.stringify(body));
        };
        if (!analyticsConfigured()) {
          send(200, { ok: true, disabled: true });
          return;
        }
        if (analyticsLimiter(req.socket.remoteAddress || "unknown")) {
          send(429, { ok: false, error: "Too many analytics requests. Try again later." });
          return;
        }

        let body: Record<string, unknown> | Array<Record<string, unknown>> | null = null;
        if (req.method === "POST") {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            if (chunks.reduce((sum, c) => sum + c.length, 0) > ANALYTICS_MAX_BODY_BYTES) {
              send(413, { ok: false, error: "Request body is too large" });
              return;
            }
          }
          const parsed = parseAnalyticsBody(Buffer.concat(chunks).toString("utf8"), ANALYTICS_MAX_BODY_BYTES);
          if (!parsed.ok) {
            send(parsed.status, { ok: false, error: parsed.error });
            return;
          }
          body = parsed.body;
        }
        if (req.method !== "POST" && req.method !== "GET") {
          send(405, { ok: false, error: "Method not allowed" });
          return;
        }
        const result = await processAnalyticsRequest({
          method: req.method,
          body,
          headers: req.headers,
        });
        send(result.status, result.json);
      });
    },
  };
}

const sharedFilesLimiter = createSharedFilesLimiter(120);

function sharedFilesApiDev(): Plugin {
  return {
    name: "shared-files-api-dev",
    configureServer(server) {
      server.middlewares.use("/api/shared-files", async (req, res) => {
        const send = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          res.end(JSON.stringify(body));
        };
        if (!sharedFilesConfigured()) {
          send(200, { ok: true, disabled: true });
          return;
        }
        if (sharedFilesLimiter(req.socket.remoteAddress || "unknown")) {
          send(429, { ok: false, error: "Too many shared file requests. Try again later." });
          return;
        }
        if (!["POST", "GET", "DELETE"].includes(req.method || "")) {
          send(405, { ok: false, error: "Method not allowed" });
          return;
        }
        let body: Record<string, unknown> | null = null;
        if (req.method === "POST") {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            if (chunks.reduce((sum, c) => sum + c.length, 0) > SHARED_FILES_MAX_BODY_BYTES) {
              send(413, { ok: false, error: "Request body is too large" });
              return;
            }
          }
          const parsed = parseSharedFilesBody(Buffer.concat(chunks).toString("utf8"), SHARED_FILES_MAX_BODY_BYTES);
          if (!parsed.ok) {
            send(parsed.status, { ok: false, error: parsed.error });
            return;
          }
          body = parsed.body;
        }
        const url = new URL(req.url || "", "http://localhost");
        const query = {
          action: url.searchParams.get("action") || "",
          id: url.searchParams.get("id") || "",
          company: url.searchParams.get("company") || "",
          department: url.searchParams.get("department") || "",
          did: url.searchParams.get("did") || "",
        };
        const result = await processSharedFilesRequest({
          method: req.method || "GET",
          body,
          query,
          headers: req.headers,
        });
        send(result.status, result.json);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const site = resolveSiteMetadata(mode);
  return {
    plugins: [react(), licenseApiDev(), metadataApiDev(), analyticsApiDev(), sharedFilesApiDev(), ocrAssetPlugin(), seoMetadata(site), swVersionPlugin()],
    base: "./",
    resolve: {
      preserveSymlinks: true,
    },
    optimizeDeps: {
      include: ["onnxruntime-web/webgpu"],
    },
    server: {
      host: "127.0.0.1",
      headers: {
        "Cache-Control": "no-store",
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Embedder-Policy": "require-corp",
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            "react-vendor": ["react", "react-dom"],
          },
        },
      },
    },
  };
});
