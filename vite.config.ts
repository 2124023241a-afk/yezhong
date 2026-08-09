import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

function siteUrl() {
  return (process.env.VITE_SITE_URL || "https://YOUR_DOMAIN").replace(/\/+$/, "");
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
        "seo/convert-pdf-to-word-without-uploading.html",
        "seo/free-image-compressor-online.html",
        "seo/merge-pdf-files-without-uploading.html",
        "seo/pdf-to-images-without-uploading.html",
        "seo/ocr-scanned-pdf-to-text.html",
      ]);
      const files = (await collectFiles(dist).catch(() => []));
      for (const file of files) {
        const rel = path.relative(dist, file).split(path.sep).join("/");
        if (!targets.has(rel)) continue;
        const html = await readFile(file, "utf8");
        await writeFile(file, html.replaceAll("%SITE_URL%", siteUrl()), "utf8");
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
  plugins: [react(), licenseApiDev(), seoMetadata()],
  base: "./",
});
