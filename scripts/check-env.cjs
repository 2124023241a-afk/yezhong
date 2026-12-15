const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

const PLACEHOLDER =
  /example\.[a-z]{2,}|prod_{2,}x|support@example\.[a-z]{2,}|creem_{2,}x|your-domain|your_domain|YOUR_[A-Z_]+|CHANGE_ME/i;
const URL_REQUIRED = /^https:\/\/.+/i;
const SITE_URL_REQUIRED = /^(https:\/\/[^\s/?#]+|http:\/\/localhost(?::\d+)?)$/i;
const EMAIL_REQUIRED = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function loadDotEnv() {
  const parsed = {};
  for (const file of [".env", ".env.local"]) {
    const filePath = path.join(ROOT, file);
    if (!fs.existsSync(filePath)) continue;
    for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (key) parsed[key] = value;
    }
  }
  return parsed;
}

function valueFor(key, dotEnv) {
  return process.env[key] !== undefined ? process.env[key] : dotEnv[key];
}

function isPlaceholder(value) {
  return !value || PLACEHOLDER.test(value);
}

function assertConfig(mode = "all") {
  const dotEnv = loadDotEnv();
  const errors = [];
  const requirements = [
    {
      key: "VITE_PAYMENT_MONTHLY",
      label: "Creem monthly checkout URL",
      modes: ["build", "all"],
      validate: (v) => URL_REQUIRED.test(v),
    },
    {
      key: "VITE_PAYMENT_ANNUAL",
      label: "Creem annual checkout URL",
      modes: ["build", "all"],
      validate: (v) => URL_REQUIRED.test(v),
    },
    {
      key: "VITE_PAYMENT_TOKENS",
      label: "Creem 50-conversion checkout URL",
      modes: ["build", "all"],
      validate: (v) => URL_REQUIRED.test(v),
    },
    {
      key: "VITE_PAYMENT_LIFETIME",
      label: "Creem lifetime checkout URL",
      modes: ["build", "all"],
      validate: (v) => URL_REQUIRED.test(v),
    },
    {
      key: "VITE_SITE_URL",
      label: "Public site URL for canonical/OG/sitemap metadata",
      modes: ["build", "all"],
      validate: (v) => SITE_URL_REQUIRED.test(v),
    },
    {
      key: "VITE_SUPPORT_EMAIL",
      label: "Public support email",
      modes: ["build", "all"],
      validate: (v) => EMAIL_REQUIRED.test(v),
    },
    {
      key: "VITE_CUSTOMER_PORTAL_URL",
      label: "Customer portal URL",
      modes: ["build", "all"],
      validate: (v) => URL_REQUIRED.test(v),
    },
    {
      key: "CREEM_API_KEY",
      label: "Creem API key",
      modes: ["server", "all"],
      validate: () => true,
    },
    {
      key: "CREEM_PRODUCT_IDS",
      label: "Creem Pro product IDs",
      modes: ["server", "all"],
      validate: (v) => v.split(",").every((id) => id.trim().length > 0),
    },
    {
      key: "CREEM_TOKEN_PRODUCT_IDS",
      label: "Creem token product ID",
      modes: ["server", "all"],
      validate: (v) => v.split(",").every((id) => id.trim().length > 0),
    },
  ];

  for (const req of requirements) {
    if (!req.modes.includes(mode)) continue;
    const value = valueFor(req.key, dotEnv);
    if (isPlaceholder(value) || !req.validate(value)) {
      errors.push(`${req.key} (${req.label})`);
    }
  }

  if (process.env.CREEM_API_BASE && isPlaceholder(process.env.CREEM_API_BASE)) {
    errors.push("CREEM_API_BASE (optional Creem API base URL)");
  }

  const boardProductIds = valueFor("CREEM_BOARD_PRODUCT_IDS", dotEnv);
  if (boardProductIds) {
    if (isPlaceholder(boardProductIds)) {
      errors.push("CREEM_BOARD_PRODUCT_IDS (optional board product mapping)");
    } else {
      const boardIds = new Set([
        "accounting",
        "construction",
        "care",
        "logistics",
        "retail",
      ]);
      const entries = boardProductIds.split(",").map((entry) => entry.trim()).filter(Boolean);
      const invalid = entries.some((entry) => {
        const separator = entry.includes("=") ? "=" : ":";
        const splitAt = entry.indexOf(separator);
        const boardId = splitAt > 0 ? entry.slice(0, splitAt).trim() : "";
        const products = splitAt > 0
          ? entry.slice(splitAt + 1).split("|").map((id) => id.trim()).filter(Boolean)
          : [];
        return !boardIds.has(boardId) || products.length === 0;
      });
      if (!entries.length || invalid) {
        errors.push(
          "CREEM_BOARD_PRODUCT_IDS (expected board=product[|product],... with known board ids)"
        );
      }
    }
  }

  if (errors.length) {
    console.error(
      "[check-env] FAIL: " +
        errors.join(", ") +
        ". Copy .env.example to .env and fill in real values, or set them in the deployment dashboard."
    );
    process.exit(1);
  }

  console.log(`[check-env] ${mode} configuration OK`);
}

module.exports = { assertConfig, loadDotEnv };

if (require.main === module) {
  assertConfig(process.argv[2] || "all");
}
