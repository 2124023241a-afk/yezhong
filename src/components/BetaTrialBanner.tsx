import { Sparkles, ArrowRight, Lock, CheckCircle2 } from "lucide-react";
import type { BoardId } from "../config/boards";
import { BOARD_TRIAL_LIMIT, boardById, trialFull, trialNearLimit } from "../config/boards";
import { useAppLocale } from "./useAppLocale";
import { useBilling } from "./BillingContext";

interface Props {
  boardId: BoardId;
  count: number;
}

// βボード共通の「検証プログラム」バナー。
// 無料枠（50件）を超えると新規追加がブロックされる（ハードゲート）。
// 継続利用が有効な端末では無制限。
export default function BetaTrialBanner({ boardId, count }: Props) {
  const { t } = useAppLocale();
  const { boardEntitlements } = useBilling();
  const board = boardById(boardId);

  const goPricing = () => {
    window.location.hash = "#/pricing";
  };

  if (board.status !== "beta") return null;

  if (boardEntitlements.includes(boardId)) {
    return (
      <div className="beta-banner subscribed">
        <span className="beta-banner-badge"><CheckCircle2 size={14} /> {t("betaSubscribed")}</span>
        <span className="beta-banner-text">{t("betaSubscribedText")}</span>
      </div>
    );
  }

  const full = trialFull(count);
  const near = trialNearLimit(count);

  return (
    <div className={"beta-banner" + (full ? " full" : near ? " near-limit" : "")}>
      <span className="beta-banner-badge"><Sparkles size={14} /> {t("betaTrialBadge")}</span>
      <span className="beta-banner-text">
        {full
          ? t("betaTrialFull", { limit: BOARD_TRIAL_LIMIT })
          : near
            ? t("betaTrialNearLimit", { count, limit: BOARD_TRIAL_LIMIT })
            : t("betaTrialText", { limit: BOARD_TRIAL_LIMIT })}
      </span>
      <button type="button" className="beta-banner-cta" onClick={goPricing}>
        <Lock size={12} /> {full ? t("betaTrialUpgradeNow") : t("betaTrialCta")} <ArrowRight size={12} />
      </button>
    </div>
  );
}
