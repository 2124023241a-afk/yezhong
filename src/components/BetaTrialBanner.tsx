import { Sparkles, ArrowRight, Lock, CheckCircle2 } from "lucide-react";
import type { BoardId } from "../config/boards";
import { BOARD_TRIAL_LIMIT, boardById, trialFull, trialNearLimit } from "../config/boards";
import { isBoardSubscribed } from "../lib/subscriptions";
import { useAppLocale } from "./useAppLocale";

interface Props {
  boardId: BoardId;
  count: number;
}

// βボード共通の「無料トライアル」バナー。
// 無料枠（50件）を超えると新規追加がブロックされる（ハードゲート）。
// 正式プラン契約中は無制限。
export default function BetaTrialBanner({ boardId, count }: Props) {
  const { t } = useAppLocale();
  const board = boardById(boardId);

  const goPricing = () => {
    window.location.hash = "#/pricing";
  };

  if (board.status !== "beta") return null;

  if (isBoardSubscribed(boardId)) {
    return (
      <div className="beta-banner subscribed">
        <span className="beta-banner-badge"><CheckCircle2 size={13} /> {t("betaSubscribed")}</span>
        <span className="beta-banner-text">{t("betaSubscribedText", { price: board.priceMonthly })}</span>
      </div>
    );
  }

  const full = trialFull(count);
  const near = trialNearLimit(count);

  return (
    <div className={"beta-banner" + (full ? " full" : near ? " near-limit" : "")}>
      <span className="beta-banner-badge"><Sparkles size={13} /> {t("betaTrialBadge")}</span>
      <span className="beta-banner-text">
        {full
          ? t("betaTrialFull", { limit: BOARD_TRIAL_LIMIT })
          : near
            ? t("betaTrialNearLimit", { count, limit: BOARD_TRIAL_LIMIT })
            : t("betaTrialText", { price: board.priceMonthly, limit: BOARD_TRIAL_LIMIT })}
      </span>
      <button type="button" className="beta-banner-cta" onClick={goPricing}>
        <Lock size={12} /> {full ? t("betaTrialUpgradeNow") : t("betaTrialCta")} <ArrowRight size={12} />
      </button>
    </div>
  );
}