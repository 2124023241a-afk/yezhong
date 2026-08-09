function json(status, body) {
  return {
    statusCode: status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "SAMEORIGIN",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    },
    body: JSON.stringify(body),
  };
}

function splitEnvList(value) {
  return (value || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

function isAllowedProduct(data) {
  const allowed = [
    ...splitEnvList(process.env.CREEM_PRODUCT_IDS),
    ...splitEnvList(process.env.CREEM_TOKEN_PRODUCT_IDS),
  ];
  if (!allowed.length) return true;
  return allowed.includes(String(data?.product_id));
}

function resolvePlan(data) {
  const tokenProductIds = splitEnvList(process.env.CREEM_TOKEN_PRODUCT_IDS);
  return tokenProductIds.length && tokenProductIds.includes(String(data?.product_id))
    ? "tokens"
    : "pro";
}

function extractInstance(data) {
  const instance = Array.isArray(data?.instance) ? data.instance[0] : data?.instance;
  return instance?.id || "";
}

function providerError(data, fallback) {
  return data?.error?.message || data?.message || data?.error || fallback;
}

export async function handler(event) {
  if (event.httpMethod !== "POST") {
    return json(405, { valid: false, error: "Method not allowed" });
  }
  if ((event.body || "").length > 65536) {
    return json(413, { valid: false, error: "Request body is too large" });
  }

  const apiKey = process.env.CREEM_API_KEY;
  if (!apiKey) {
    return json(503, { valid: false, error: "License service is not configured" });
  }

  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { valid: false, error: "Invalid request body" });
  }

  let { action, key, instance, instanceId } = body || {};
  if (!["activate", "validate", "deactivate"].includes(action)) {
    return json(400, { valid: false, error: "Unsupported action" });
  }
  if (typeof key !== "string" || !key.trim()) {
    return json(400, { valid: false, error: "License key is required" });
  }

  const payload = { key: key.trim() };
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
      return json(400, { valid: false, error: "Instance ID is required" });
    }
    payload.instance_id = instanceId;
  }

  let data;
  try {
    const apiBase = process.env.CREEM_API_BASE || "https://api.creem.io/v1";
    const res = await fetch(`${apiBase}/licenses/${action}`, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
    data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return json(res.status >= 500 ? 502 : 400, {
        valid: false,
        error: providerError(data, "License provider error"),
      });
    }
  } catch {
    return json(502, { valid: false, error: "License provider is unreachable" });
  }

  if (action !== "deactivate" && !isAllowedProduct(data)) {
    return json(403, { valid: false, error: "License does not belong to this product" });
  }

  return json(200, {
    activated: action === "activate" && data.status === "active",
    deactivated: action === "deactivate",
    valid: action !== "deactivate" && data.status === "active",
    instanceId: extractInstance(data) || instanceId || "",
    plan: action === "deactivate" ? "pro" : resolvePlan(data),
    error: providerError(data, ""),
  });
}
