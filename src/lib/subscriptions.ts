// ボードの正式プラン契約状態（端末内）。
// 無料トライアル（50件）を超えるには、対象ボードの正式プラン契約が必要。
// 購入（Creem 等）の完了コールバックから markBoardSubscribed を呼ぶ。

import type { BoardId } from "../config/boards";

const KEY = "ft-board-subs";

export function loadBoardSubscriptions(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "boolean") out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function isBoardSubscribed(id: BoardId): boolean {
  return loadBoardSubscriptions()[id] === true;
}

export function markBoardSubscribed(id: BoardId): void {
  const subs = loadBoardSubscriptions();
  subs[id] = true;
  try {
    localStorage.setItem(KEY, JSON.stringify(subs));
  } catch {}
}

export function markBoardUnsubscribed(id: BoardId): void {
  const subs = loadBoardSubscriptions();
  delete subs[id];
  try {
    localStorage.setItem(KEY, JSON.stringify(subs));
  } catch {}
}