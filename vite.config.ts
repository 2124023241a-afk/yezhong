import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

function siteUrl() {
  return (process.env.VITE_SITE_URL || "https://YOUR_DOMAIN").replace(/\/+$/, "");
}

function ocrAssetPlugin(): Plugin {
  const root = process.cwd();
  const fileMap: [string, string][] = [
    ["node_modules/tesseract.js/dist/worker.min.js", "ocr/worker.min.js"],
    ["node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "ocr/lang/eng.traineddata.gz"],
    ["node_modules/@tesseract.js-data/chi_sim/4.0.0_best_int/chi_sim.traineddata.gz", "ocr/lang/chi_sim.traineddata.gz"],
  ];
  return {
    name: "ocr-assets",
    configureServer(server) {
      server.middlewares.use("/ocr", (req, res, next) => {
        const pathname = req.url ? decodeURIComponent(req.url.split("?")[0]) : "";
        let source = "";
        if (pathname === "/worker.min.js") {
          source = "node_modules/tesseract.js/dist/worker.min.js";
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
          : ext === ".js" ? "text/javascript"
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
      const coreFiles = (await readdir(coreDir)).filter((f) =>
        f.startsWith("tesseract-core") && (f.endsWith(".wasm") || f.endsWith(".wasm.js"))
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

function seoMetadata(): Plugin {
  return {
    name: "seo-metadata",
    transformIndexHtml(html) {
      return html.replaceAll("%SITE_URL%", siteUrl());
    },
    async closeBundle() {
      const dist = path.resolve(process.cwd(), "dist");
      const targets = new Set([
        "index.html",
        "robots.txt",
        "sitemap.xml",
        ".well-known/security.txt",
        "seo/convert-pdf-to-word-without-uploading.html",
        "seo/free-image-compressor-online.html",
        "seo/merge-pdf-files-without-uploading.html",
        "seo/pdf-to-images-without-uploading.html",
        "seo/ocr-scanned-pdf-to-text.html",
      ]);
      const files = (await collectFiles(dist).catch(() => []));
      for (const file of files) {
        const rel = path.relative(dist, file).split(path.sep).join("/");
        const isTarget = targets.has(rel) || /\.(js|mjs|html)$/i.test(rel);
        if (!isTarget) continue;
        const html = await readFile(file, "utf8");
        const replaced = html
          .replaceAll("%SITE_URL%", siteUrl())
          .replaceAll("%SUPPORT_EMAIL%", process.env.VITE_SUPPORT_EMAIL || "")
          .replaceAll("example.com", "example.invalid");
        await writeFile(file, replaced, "utf8");
      }
    },
  };
}

function splitEnvList(value: string | undefined) {
  return (value || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

function resolvePlan(data: Record<string, any>) {
  const tokenProductIds = splitEnvList(process.env.CREEM_TOKEN_PRODUCT_IDS);
  return tokenProductIds.length && tokenProductIds.includes(String(data.product_id))
    ? "tokens"
    : "pro";
}

function extractInstance(data: Record<string, any>) {
  const instance = Array.isArray(data.instance) ? data.instance[0] : data.instance;
  return instance?.id || "";
}

function providerError(data: Record<string, any>, fallback: string) {
  return data?.error?.message || data?.message || data?.error || fallback;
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

        const apiKey = process.env.CREEM_API_KEY;
        if (!apiKey) {
          send(503, { valid: false, error: "License service is not configured" });
          return;
        }

        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          if (chunks.reduce((sum, c) => sum + c.length, 0) > 65536) {
            send(413, { valid: false, error: "Request body is too large" });
            return;
          }
        }
        let body: Record<string, unknown>;
        try {
          body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        } catch {
          send(400, { valid: false, error: "Invalid request body" });
          return;
        }

        let { action, key, instance, instanceId } = body;
        if (!["activate", "validate", "deactivate"].includes(action as string)) {
          send(400, { valid: false, error: "Unsupported action" });
          return;
        }
        if (typeof key !== "string" || !key.trim()) {
          send(400, { valid: false, error: "License key is required" });
          return;
        }

        const payload: Record<string, string> = { key: key.trim() };
        if (action === "activate") {
          payload.instance_name = typeof instance === "string" && instance.trim()
            ? instance.trim()
            : "format-toolkit-web";
        }
        if (action === "validate") {
          if (typeof instanceId === "string" && instanceId) {
            payload.instance_id = instanceId;
          } else {
            action = "activate";
            payload.instance_name = typeof instance === "string" && instance.trim()
              ? instance.trim()
              : "format-toolkit-web";
          }
        }
        if (action === "deactivate") {
          if (typeof instanceId !== "string" || !instanceId) {
            send(400, { valid: false, error: "Instance ID is required" });
            return;
          }
          payload.instance_id = instanceId;
        }

        let data: Record<string, any>;
        try {
          const apiBase = process.env.CREEM_API_BASE || "https://api.creem.io/v1";
          const lsRes = await fetch(`${apiBase}/licenses/${action}`, {
            method: "POST",
            headers: {
              "x-api-key": apiKey,
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify(payload),
          });
          data = (await lsRes.json().catch(() => ({}))) as Record<string, any>;
          if (!lsRes.ok) {
            send(lsRes.status >= 500 ? 502 : 400, {
              valid: false,
              error: providerError(data, "License provider error"),
            });
            return;
          }
        } catch {
          send(502, { valid: false, error: "License provider is unreachable" });
          return;
        }

        const allowedProducts = [
          ...splitEnvList(process.env.CREEM_PRODUCT_IDS),
          ...splitEnvList(process.env.CREEM_TOKEN_PRODUCT_IDS),
        ];
        const productMismatch =
          allowedProducts.length && !allowedProducts.includes(String(data.product_id));
        if (action !== "deactivate" && productMismatch) {
          send(403, { valid: false, error: "License does not belong to this product" });
          return;
        }

        send(200, {
          activated: action === "activate" && data.status === "active",
          deactivated: action === "deactivate",
          valid: action !== "deactivate" && data.status === "active",
          instanceId: extractInstance(data) || instanceId || "",
          plan: action === "deactivate" ? "pro" : resolvePlan(data),
          error: providerError(data, ""),
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), licenseApiDev(), ocrAssetPlugin(), seoMetadata()],
  base: "./",
});
