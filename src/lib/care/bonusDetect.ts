// 介護記録の内容から加算対象を自動検出する。

import type { CareRecord } from "./types";

const RULES: { itemId: string; label: string; keywords: string[] }[] = [
  { itemId: "kino", label: "個別機能訓練加算", keywords: ["機能訓練", "歩行訓練", "運動", "リハビリ"] },
  { itemId: "adl", label: "ADL維持等加算", keywords: ["adl", "入浴", "食事介助", "移乗", "排泄"] },
  { itemId: "kouku", label: "口腔・栄養スクリーニング加算", keywords: ["口腔", "栄養", "嚥下", "食事量"] },
  { itemId: "kyotaku", label: "居宅療養管理指導（医療連携）", keywords: ["医療", "医師", "連携", "訪問診療", "看護"] },
];

export interface BonusDetection {
  itemId: string;
  label: string;
  count: number;
}

export function detectBonusFromRecords(records: CareRecord[]): BonusDetection[] {
  const map = new Map<string, number>();
  for (const r of records) {
    const text = (r.content || "").toLowerCase();
    for (const rule of RULES) {
      if (rule.keywords.some((k) => text.includes(k))) {
        map.set(rule.itemId, (map.get(rule.itemId) ?? 0) + 1);
      }
    }
  }
  return [...map.entries()]
    .map(([itemId, count]) => ({ itemId, count, label: RULES.find((r) => r.itemId === itemId)?.label ?? itemId }))
    .sort((a, b) => b.count - a.count);
}