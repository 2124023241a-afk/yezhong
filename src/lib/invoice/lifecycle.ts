// 取引の論理削除（ゴミ箱）まわりの共通判定。
// 削除しても記録は残す（監査チェーンを切らない）ため、表示・集計・書き出しの
// 各所で「生きている項目」だけを使う必要がある。

import type { InvoiceItem } from "./types";

export function isLiveItem(item: InvoiceItem): boolean {
  return !item.deletedAt;
}

export function liveItems(items: InvoiceItem[]): InvoiceItem[] {
  return items.filter(isLiveItem);
}

export function trashedItems(items: InvoiceItem[]): InvoiceItem[] {
  return items.filter((item) => !!item.deletedAt);
}

export function markDeleted(items: InvoiceItem[], ids: Iterable<string>, at: string): InvoiceItem[] {
  const target = new Set(ids);
  return items.map((item) => (target.has(item.id) ? { ...item, deletedAt: at } : item));
}

export function markRestored(items: InvoiceItem[], ids: Iterable<string>): InvoiceItem[] {
  const target = new Set(ids);
  return items.map((item) => {
    if (!target.has(item.id) || !item.deletedAt) return item;
    const { deletedAt: _deletedAt, ...rest } = item;
    return rest;
  });
}
