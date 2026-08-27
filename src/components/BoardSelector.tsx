import { ArrowRight, Calculator, Factory, ShoppingBag, Stethoscope, Truck, type LucideIcon } from "lucide-react";
import { BOARDS, type BoardConfig } from "../config/boards";
import { useAppLocale } from "./useAppLocale";

const ICONS: Record<string, LucideIcon> = {
  calculator: Calculator,
  factory: Factory,
  stethoscope: Stethoscope,
  truck: Truck,
  shopping: ShoppingBag,
};

interface Props {
  onOpenBoard: (board: BoardConfig) => void;
}

// 業種別ボード選択: 顧客は自分の業種のボードを選んで契約する。
export default function BoardSelector({ onOpenBoard }: Props) {
  const { t } = useAppLocale();

  return (
    <section className="board-selector">
      <div className="board-selector-head">
        <h2>{t("boardsTitle")}</h2>
        <p>{t("boardsDesc")}</p>
      </div>
      <div className="board-grid">
        {BOARDS.map((board) => {
          const Icon = ICONS[board.icon] || Calculator;
          const active = board.status === "active";
          return (
            <button
              key={board.id}
              type="button"
              className={"board-card" + (active ? " active" : " planned")}
              onClick={() => onOpenBoard(board)}
            >
              <span className="board-icon"><Icon size={18} /></span>
              <span className="board-body">
                <strong>{board.name}</strong>
                <small>{board.tagline}</small>
                <em>{active ? t("boardAvailable") : t("boardPlanned")}</em>
              </span>
              <ArrowRight size={14} className="board-arrow" />
            </button>
          );
        })}
      </div>
    </section>
  );
}