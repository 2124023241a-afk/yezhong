import { Sparkles, ArrowRight, Lock } from "lucide-react";
import type { BoardId } from "../config/boards";
import { boardById } from "../config/boards";
import { useAppLocale } from "./useAppLocale";

interface Props {
  boardId: BoardId;
  count: number;
}

const TRIAL_LIMIT = 100;

// βボード共通の「無料トライアル中」バナー。
// 正式版価格を提示し、データ件数が増えたら切り替えを促す（ソフトゲート）。
export default function BetaTrialBanner({ boardId, count }: Props) {
  const { t } = useAppLocale();
  const board = boardById(boardId);

  const goPricing = () => {
    window.location.hash = "#/pricing";
  };

  if (board.status !== "beta") return null;

  return (
    <div className={"beta-banner" + (count >= TRIAL_LIMIT ? " near-limit" : "")}>
      <span className="beta-banner-badge"><Sparkles size={13} /> {t("betaTrialBadge")}</span>
      <span className="beta-banner-text">
        {count >= TRIAL_LIMIT
          ? t("betaTrialLimit", { count })
          : t("betaTrialText", { price: board.priceMonthly })}
      </span>
      <button type="button" className="beta-banner-cta" onClick={goPricing}>
        <Lock size={12} /> {t("betaTrialCta")} <ArrowRight size={12} />
      </button>
    </div>
  );
}