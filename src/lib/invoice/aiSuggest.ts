// AI仕訳アシスト: 取引ごとに科目候補・信頼度・根拠を提示する（ローカル規則）。
// 最終判断はユーザーが行う。根拠を明示して「確定/変更」の確認フローを提供する。

import type { InvoiceItem } from "./types.ts";
import { suggestJournal } from "./journals.ts";
import { getLearnedValue } from "./fieldLearning.ts";

export interface AiSuggestion {
  debit: string;
  credit: string;
  confidence: number;
  reasons: string[];
}

function mostCommon(values: string[]): string {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
}

// 同一取引先・カテゴリ・支払方法・書類種別から科目候補と根拠を生成。
export function suggestForItem(item: InvoiceItem, history: InvoiceItem[]): AiSuggestion {
  const direction = item.fields?.direction === "income" ? "income" : "expense";
  const suggestion = suggestJournal({
    direction,
    amount: 0,
    category: item.fields?.category,
    paymentMethod: item.fields?.paymentMethod,
  });

  const reasons: string[] = [];
  let confidence = 0.5;

  // 過去の確定履歴（フィールド学習）を最優先の根拠とする。
  const learned =
    direction === "expense" && item.clientId && item.fields?.issuer
      ? getLearnedValue(item.clientId, item.fields.issuer, "category")
      : null;
  if (learned) {
    reasons.unshift(`過去の確定履歴から「${learned.value}」（${learned.count}回）`);
    confidence += 0.2;
  }

  const sameIssuer = history.filter(
    (h) => h.id !== item.id && h.fields?.issuer === item.fields?.issuer && h.fields?.category && h.fields?.direction === direction
  );
  if (sameIssuer.length > 0) {
    const common = mostCommon(sameIssuer.map((h) => h.fields?.category || ""));
    reasons.push(`過去${sameIssuer.length}件の同一取引先で「${common}」`);
    confidence += 0.25;
  }

  if (item.fields?.category) {
    reasons.push("取引にカテゴリが設定済み");
    confidence += 0.15;
  }
  if (item.fields?.paymentMethod) {
    reasons.push("支払方法に基づく貸方");
    confidence += 0.1;
  }
  if (item.fields?.docType) {
    reasons.push("書類種別に基づく判定");
    confidence += 0.1;
  }
  reasons.push(direction === "income" ? "収入として判定" : "支出として判定");

  return {
    debit: learned ? learned.value : suggestion.debit,
    credit: suggestion.credit,
    confidence: Math.min(0.97, Math.round(confidence * 100) / 100),
    reasons,
  };
}