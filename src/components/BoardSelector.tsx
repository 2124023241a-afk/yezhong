import { ArrowRight, Calculator, Factory, ShoppingBag, Stethoscope, Truck, type LucideIcon } from "lucide-react";
import { BOARDS, isBoardOpen, type BoardConfig } from "../config/boards";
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

// 正式提供中のボードと、検証協力を募るβボードを分けて表示する。
export default function BoardSelector({ onOpenBoard }: Props) {
  const { t } = useAppLocale();
  const activeBoards = BOARDS.filter((board) => board.status === "active");
  const betaBoards = BOARDS.filter((board) => board.status === "beta");
  const plannedBoards = BOARDS.filter((board) => board.status === "planned");
  const summaryItems = [
    { key: "active", boards: activeBoards, label: t("boardsActiveGroup"), desc: t("boardsActiveGroupDesc") },
    { key: "beta", boards: betaBoards, label: t("boardsBetaGroup"), desc: t("boardsBetaGroupDesc") },
    { key: "planned", boards: plannedBoards, label: t("boardsPlannedGroup"), desc: t("boardsPlannedGroupDesc") },
  ].filter((item) => item.boards.length > 0);

  const renderBoard = (board: BoardConfig) => {
    const Icon = ICONS[board.icon] || Calculator;
    const open = isBoardOpen(board);
    return (
      <button
        key={board.id}
        type="button"
        className={"board-card " + board.status + (open ? " active" : " planned")}
        onClick={() => onOpenBoard(board)}
      >
        <span className="board-icon"><Icon size={16} /></span>
        <span className="board-body">
          <strong>{board.name}</strong>
          <small>{board.tagline}</small>
        </span>
        <ArrowRight size={14} className="board-arrow" />
      </button>
    );
  };

  return (
    <section className="board-selector">
      <div className="board-selector-head">
        <h2>{t("boardsTitle")}</h2>
        <p>{t("boardsDesc")}</p>
      </div>

      <div className="board-tier-layout">
        {summaryItems.map((item) => (
          <section
            key={item.key}
            className={`board-tier-section board-tier-${item.key}`}
            aria-labelledby={`board-tier-${item.key}-title`}
          >
            <div className="board-tier-head">
              <h3 id={`board-tier-${item.key}-title`} className="board-tier-title">
                <span className={"board-tier-badge " + (item.key === "active" ? "" : item.key)}>{item.label}</span>
                <span className="board-tier-count">{item.boards.length}</span>
              </h3>
              <p>{item.desc}</p>
            </div>
            <div className={`board-grid board-grid-${item.key}`}>
              {item.boards.map(renderBoard)}
            </div>
          </section>
        ))}
      </div>
    </section>
  );
}
