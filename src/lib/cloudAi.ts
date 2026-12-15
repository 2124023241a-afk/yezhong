// 任意の視覚AI API（OpenAI互換 /chat/completions）を使った高精度抽出。
// デフォルトは端末内OCRのまま。ユーザーが明示的に有効化した場合のみ
// 画像を設定したAIサービスへ送信する（プライバシー約束を維持）。

export interface AiConfig {
  enabled: boolean;
  endpoint: string;
  key: string;
  model: string;
}

const CFG_KEY = "ft-ai-config";

export function loadAiConfig(): AiConfig | null {
  try {
    const raw = localStorage.getItem(CFG_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as AiConfig;
    if (c && typeof c.enabled === "boolean" && typeof c.endpoint === "string" && typeof c.key === "string" && typeof c.model === "string") {
      return c;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveAiConfig(c: AiConfig): void {
  try {
    localStorage.setItem(CFG_KEY, JSON.stringify(c));
  } catch {}
}

export function clearAiConfig(): void {
  try {
    localStorage.removeItem(CFG_KEY);
  } catch {}
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

const PROMPT =
  "この画像は日本の請求書または領収書です。発行元（会社名）、発行日、合計金額（税込・数値のみ）、備考・摘要を読み取り、次のJSONのみを返してください。{\"issuer\":\"\",\"issueDate\":\"YYYY-MM-DD\",\"totalAmount\":0,\"notes\":\"\"}";

export interface AiExtractResult {
  issuer: string;
  date: string;
  amount: number;
  notes: string;
}

function parseFields(content: string): AiExtractResult {
  const trimmed = content.trim();
  const jsonMatch = trimmed.match(/\{[\s\S]*\}/);
  const raw = jsonMatch ? jsonMatch[0] : trimmed;
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    const kv = [...raw.matchAll(/"([^"]+)"\s*:\s*"?([^",}]+)"?/g)];
    for (const m of kv) parsed[m[1]] = m[2];
  }
  const amount = parseInt(String(parsed.totalAmount ?? parsed.amount ?? "0").replace(/[^\d]/g, ""), 10) || 0;
  return {
    issuer: String(parsed.issuer ?? ""),
    date: String(parsed.issueDate ?? ""),
    amount,
    notes: String(parsed.notes ?? ""),
  };
}

export async function cloudAiExtract(file: File, cfg: AiConfig): Promise<AiExtractResult> {
  const dataUrl = await blobToDataUrl(file);
  const res = await fetch(cfg.endpoint.replace(/\/+$/, "") + "/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + cfg.key },
    body: JSON.stringify({
      model: cfg.model,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: PROMPT },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`AI API error (${res.status})`);
  const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const content = json?.choices?.[0]?.message?.content || "";
  return parseFields(content);
}

// テキスト生成（月次レポート等）。OpenAI互換 /chat/completions のテキストのみ。
export async function cloudAiText(prompt: string, cfg: AiConfig): Promise<string> {
  const res = await fetch(cfg.endpoint.replace(/\/+$/, "") + "/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + cfg.key },
    body: JSON.stringify({
      model: cfg.model,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`AI API error (${res.status})`);
  const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return json?.choices?.[0]?.message?.content || "";
}
