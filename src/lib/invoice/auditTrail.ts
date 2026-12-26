// 監査証跡（SHA-256 ハッシュチェーン）。
// 各取引（InvoiceItem）の内容変更をハッシュで連鎖させ、端末内データの
// 整合性確認を補助する。時刻保証・第三者認証・法令適合を単独で証明するものではない。

import type { InvoiceAuditEvent, InvoiceItem } from "./types";
import { csvCell } from "./csv.ts";

export type AuditStamp = InvoiceAuditEvent;

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// 操作者情報（誰が操作したか）。監査イベントのハッシュ対象に含める。
export interface AuditActor {
  operator?: string;
  operatorRole?: string;
}

// v1-v3 の既存チェーンを再現するための旧内容キー。
// 検証互換性のため計算方法を変更してはいけない。
export function auditContentKey(item: InvoiceItem): string {
  const { audit: _audit, auditEvents: _events, ...rest } = item;
  return JSON.stringify(rest);
}

// v4 以降の安定内容キー。プレビュー URL やファイルメタデータは端末の状態で
// 変わるため除外し、原本そのものを示す sourceFileHash は監査対象に残す。
export function auditStableContentKey(item: InvoiceItem): string {
  const {
    audit: _audit,
    auditEvents: _events,
    auditBaseline: _baseline,
    previewDataUrl: _preview,
    sourceFileSize: _size,
    sourceFileMime: _mime,
    ...rest
  } = item;
  return JSON.stringify(rest);
}

// 内容が同一かどうかを監査メタデータと実行時情報を除いて判定する。
export function auditsContentEqual(a: InvoiceItem, b: InvoiceItem): boolean {
  return auditStableContentKey(a) === auditStableContentKey(b);
}

async function eventHash(event: InvoiceAuditEvent): Promise<string> {
  if (event.version === 4) {
    return sha256(
      `${event.contentHash}|${event.prevHash}|${event.op}|${event.ts}|${event.operator || ""}|${event.operatorRole || ""}|${event.sourceFileHash || ""}`
    );
  }
  if (event.version === 3) {
    return sha256(
      `${event.contentHash}|${event.prevHash}|${event.op}|${event.ts}|${event.operator || ""}|${event.operatorRole || ""}`
    );
  }
  if (event.version === 2) {
    return sha256(`${event.contentHash}|${event.prevHash}|${event.op}|${event.ts}`);
  }
  return sha256(event.contentHash + "|" + event.prevHash);
}

// 監査メタデータの v1（version 未設定）を v1 として扱う。
// v2/v3 のイベントに version: 1 を上書きしてしまうと検証が必ず失敗するため。
function normalizedEvent(event: InvoiceAuditEvent): InvoiceAuditEvent {
  return event.version ? event : { ...event, version: 1 };
}

// 旧イベントはプレビュー URL などの実行時情報を含む内容ハッシュを持つ場合がある。
// 旧イベント自体は書き換えず、読み込み時点の安定内容を移行基準として付ける。
// 次回の保存で実内容が変わっていれば v4 イベントとして追記される。
export async function prepareLoadedAuditItem(item: InvoiceItem): Promise<InvoiceItem> {
  const latest = item.auditEvents?.length ? item.auditEvents.at(-1) : item.audit;
  if (!latest || latest.version === 4) return item;
  const contentHash = await sha256(auditStableContentKey(item));
  if (item.auditBaseline?.eventHash === latest.hash && item.auditBaseline.contentHash === contentHash) {
    return item;
  }
  return {
    ...item,
    auditBaseline: {
      contentHash,
      eventHash: latest.hash,
      createdAt: new Date().toISOString(),
    },
  };
}

// 内容が変わっている場合のみ新しいスタンプを付与する。
// force を指定すると内容が同じでも操作イベントを追記する（復元など内容を変えない操作の記録用）。
export async function stampItem(
  item: InvoiceItem,
  op?: string,
  options?: { force?: boolean } & AuditActor,
): Promise<InvoiceItem> {
  const content = auditStableContentKey(item);
  const contentHash = await sha256(content);
  const history = item.auditEvents?.length
    ? [...item.auditEvents]
    : item.audit
      ? [normalizedEvent(item.audit)]
      : [];
  const latest = history.at(-1);
  const legacyContentHash = latest && latest.version !== 4
    ? await sha256(auditContentKey(item))
    : "";
  const baselineUnchanged = !!latest &&
    latest.version !== 4 &&
    item.auditBaseline?.eventHash === latest.hash &&
    item.auditBaseline.contentHash === contentHash;
  const unchanged = latest?.version === 4
    ? latest.contentHash === contentHash
    : !!latest && (latest.contentHash === legacyContentHash || baselineUnchanged);
  if (!options?.force && item.audit && unchanged) {
    if (!item.auditEvents?.length) {
      const legacy = normalizedEvent(item.audit);
      return { ...item, audit: legacy, auditEvents: [legacy] };
    }
    return item;
  }
  const prevHash = history.at(-1)?.hash || "";
  const ts = new Date().toISOString();
  const nextOp = op || (item.audit ? "update" : "create");
  const operator = (options?.operator || "").trim();
  const operatorRole = (options?.operatorRole || "").trim();
  const sourceFileHash = item.sourceFileHash || "";
  const hash = await sha256(`${contentHash}|${prevHash}|${nextOp}|${ts}|${operator}|${operatorRole}|${sourceFileHash}`);
  const stamp: AuditStamp = {
    hash,
    prevHash,
    contentHash,
    ts,
    op: nextOp,
    version: 4,
    ...(sourceFileHash ? { sourceFileHash } : {}),
    ...(operator ? { operator } : {}),
    ...(operatorRole ? { operatorRole } : {}),
  };
  return {
    ...item,
    audit: stamp,
    auditEvents: [...history, stamp].slice(-500),
  };
}

// 操作の意味（confirm / revert / payment など）を呼び出し側から与えて一括スタンプする。
// opFor は同期的に評価されるため、非同期処理中の上書きに影響されない。
export async function stampItems(
  items: InvoiceItem[],
  opFor?: (item: InvoiceItem) => string | undefined,
  forceFor?: (item: InvoiceItem) => boolean | undefined,
  actor?: AuditActor,
): Promise<InvoiceItem[]> {
  return Promise.all(
    items.map((i) =>
      stampItem(i, opFor ? opFor(i) : undefined, {
        force: forceFor ? forceFor(i) : false,
        operator: actor?.operator,
        operatorRole: actor?.operatorRole,
      })
    ),
  );
}

// ハッシュの整合性を検証（改ざん検知）。
export async function verifyItemAudit(item: InvoiceItem): Promise<{ valid: boolean; reason?: string }> {
  const events = item.auditEvents?.length
    ? item.auditEvents
    : item.audit
      ? [normalizedEvent(item.audit)]
      : [];
  if (!events.length) return { valid: false, reason: "no-audit" };
  const legacyContentHash = await sha256(auditContentKey(item));
  const stableContentHash = await sha256(auditStableContentKey(item));
  // 履歴は最大 500 件で切り詰めるため、先頭イベントの prevHash を起点に検証する。
  // （切り捨てられた過去分は検証対象外だが、以降の連鎖と内容ハッシュは検証できる）
  let prevHash = events[0].prevHash;
  for (const event of events) {
    if (event.prevHash !== prevHash) return { valid: false, reason: "event-chain-mismatch" };
    const expected = await eventHash(event);
    if (expected !== event.hash) return { valid: false, reason: "event-hash-mismatch" };
    prevHash = event.hash;
  }
  const latest = events[events.length - 1];
  const directContentMatch = stableContentHash === latest.contentHash ||
    (latest.version !== 4 && legacyContentHash === latest.contentHash);
  const migratedLegacyMatch = latest.version !== 4 &&
    item.auditBaseline?.eventHash === latest.hash &&
    item.auditBaseline.contentHash === stableContentHash;
  if (!directContentMatch && !migratedLegacyMatch) return { valid: false, reason: "content-mismatch" };
  if (item.audit && item.audit.hash !== latest.hash) return { valid: false, reason: "latest-stamp-mismatch" };
  return { valid: true };
}

// --- メモリ状態とストレージの監査メタデータ同期 -------------------------------
// 監査イベントはストレージ書き込み時に生成される。生成結果を React 状態へ
// 書き戻さないと、次の保存で同じ内容に再スタンプされ履歴が重複する。
// 下記の 3 関数はその同期処理を純粋関数として提供し、UI から独立してテストできる。

export interface AuditRecord {
  content: string;
  audit: InvoiceAuditEvent;
  auditEvents: InvoiceAuditEvent[];
}

export type AuditRecordMap = Map<string, AuditRecord>;

// スタンプ済みアイテムからメモリキャッシュ用のレコードを作る。
export function auditRecordOf(item: InvoiceItem): AuditRecord | null {
  if (!item.audit) return null;
  const auditEvents = item.auditEvents?.length
    ? item.auditEvents
    : [normalizedEvent(item.audit)];
  return { content: auditStableContentKey(item), audit: item.audit, auditEvents };
}

// 保存前: 状態側のアイテム（監査情報が無い・古い）にチェーン末尾を引き継がせる。
// 内容が変わっていれば stampItem が新イベントを追加し、同じなら再スタンプしない。
export function hydrateAuditRecord(item: InvoiceItem, records: AuditRecordMap): InvoiceItem {
  const record = records.get(item.id);
  if (!record) return item;
  if (item.audit?.hash === record.audit.hash && item.auditEvents?.length) return item;
  return { ...item, audit: record.audit, auditEvents: record.auditEvents };
}

// 保存後: ストレージへ書いた監査情報を状態へ戻す。
// 保存中にユーザーが編集した行は内容が一致しないため触らない（後続の保存で正しく記録される）。
export function applyAuditRecord(item: InvoiceItem, records: AuditRecordMap): InvoiceItem {
  const record = records.get(item.id);
  if (!record) return item;
  if (item.audit?.hash === record.audit.hash && item.auditEvents?.length) return item;
  if (auditStableContentKey(item) !== record.content) return item;
  return { ...item, audit: record.audit, auditEvents: record.auditEvents };
}

export interface AuditIntegrityResult {
  valid: number;
  invalid: number;
  issues: string[];
}

// 監査チェーンの整合性を一括検証（改ざん・欠損の検出）。
export async function verifyAuditIntegrity(items: InvoiceItem[]): Promise<AuditIntegrityResult> {
  const issues: string[] = [];
  let valid = 0;
  let invalid = 0;
  for (const item of items) {
    const r = await verifyItemAudit(item);
    if (r.valid) {
      valid += 1;
    } else {
      invalid += 1;
      if (r.reason === "no-audit") {
        issues.push(`${item.id}: 監査スタンプなし`);
      } else if (r.reason === "content-mismatch") {
        issues.push(`${item.id}: 内容がハッシュと一致しません（改ざんの可能性）`);
      } else if (r.reason === "event-chain-mismatch" || r.reason === "event-hash-mismatch") {
        issues.push(`${item.id}: 操作履歴チェーンが不整合です`);
      } else {
        issues.push(`${item.id}: ハッシュチェーン不整合`);
      }
    }
  }
  return { valid, invalid, issues };
}

// 監査証跡CSV（操作履歴の出力）。
// 操作コード（op）は機械処理用にそのまま残し、日本語ラベルを別列で併記する。
export const AUDIT_OP_LABELS: Record<string, string> = {
  create: "登録",
  update: "更新",
  confirm: "確定",
  revert: "差し戻し",
  delete: "削除（ゴミ箱へ）",
  restore: "復元",
  payment: "入金消込",
  reconcile: "明細突合",
  "issuer-master-apply": "取引先マスタ反映",
  "attach-source": "原票補録",
  "merge-duplicate": "重複統合",
  "duplicate-distinct": "重複を別書類として確認",
  "duplicate-ignore": "重複警告を非表示",
  "backup-restore": "バックアップ復元",
  "board-sync": "ボード間同期",
  "export-csv": "CSV出力",
  "export-excel": "Excel出力",
  "export-pdf": "PDF出力",
  "export-ebunsho": "電子帳簿等保存パック出力",
  "export-audit-evidence": "監査証跡パッケージ出力",
  print: "印刷",
};

export function auditOpLabel(op: string): string {
  return AUDIT_OP_LABELS[op] || op;
}

export interface AuditTimelineEntry {
  item: InvoiceItem;
  event: InvoiceAuditEvent;
}

// 監査イベントを文書単位で平坦化し、時系列（古い順）で返す。
// CSV と UI タイムラインで同じ展開・並び順を共有する。
export function collectAuditEvents(items: InvoiceItem[]): AuditTimelineEntry[] {
  return items.flatMap((item) => {
    const events = item.auditEvents?.length
      ? item.auditEvents
      : item.audit
        ? [normalizedEvent(item.audit)]
        : [];
    return events.map((event) => ({ item, event }));
  }).sort((a, b) => a.event.ts.localeCompare(b.event.ts));
}

export function exportAuditCsv(items: InvoiceItem[]): string {
  const rows = collectAuditEvents(items)
    .map(({ item, event }) => [
      event.ts,
      event.op,
      auditOpLabel(event.op),
      event.operator || "",
      event.operatorRole || "",
      item.id,
      item.fields?.issuer || "",
      item.fields?.amount || item.fields?.total || "",
      event.hash,
      event.prevHash,
      event.contentHash,
    ]);
  return [
    [
      "操作日時",
      "操作",
      "操作内容",
      "操作者",
      "権限",
      "文書ID",
      "発行元",
      "金額",
      "ハッシュ",
      "前ハッシュ",
      "内容ハッシュ",
    ],
    ...rows,
  ]
    .map((r) => r.map(csvCell).join(","))
    .join("\r\n");
}
