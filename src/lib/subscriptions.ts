// サーバーで検証済みの業種ボード権利（端末内キャッシュ）。
// 購入完了だけでは付与せず、License 検証結果に含まれるボード ID のみを保存する。

import { BOARDS, type BoardId } from "../config/boards.ts";

export const BOARD_ENTITLEMENTS_KEY = "ft-board-entitlements";
const BOARD_IDS = new Set<string>(BOARDS.map((board) => board.id));

export function normalizeBoardEntitlements(value: unknown): BoardId[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is BoardId => typeof id === "string" && BOARD_IDS.has(id)))];
}

export function loadBoardEntitlements(): BoardId[] {
  try {
    // 旧版の端末内フラグは購入証明ではないため、読み込み時に破棄する。
    localStorage.removeItem("ft-board-subs");
    const raw = localStorage.getItem(BOARD_ENTITLEMENTS_KEY);
    return raw ? normalizeBoardEntitlements(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function storeBoardEntitlements(ids: readonly BoardId[]): void {
  const normalized = normalizeBoardEntitlements(ids);
  try {
    if (normalized.length) {
      localStorage.setItem(BOARD_ENTITLEMENTS_KEY, JSON.stringify(normalized));
    } else {
      localStorage.removeItem(BOARD_ENTITLEMENTS_KEY);
    }
  } catch {}
}

export function clearBoardEntitlements(): void {
  try {
    localStorage.removeItem(BOARD_ENTITLEMENTS_KEY);
    localStorage.removeItem("ft-board-subs");
  } catch {}
}

export function hasBoardAccess(id: BoardId): boolean {
  return loadBoardEntitlements().includes(id);
}

export function addBoardEntitlement(id: BoardId): void {
  storeBoardEntitlements([...loadBoardEntitlements(), id]);
}

export function removeBoardEntitlement(id: BoardId): void {
  storeBoardEntitlements(loadBoardEntitlements().filter((boardId) => boardId !== id));
}
