import { useState, useEffect, useCallback, useRef } from "react";
import type { LucideIcon } from "lucide-react";

import { useAppLocale } from "./useAppLocale";

interface ToolItem { id: string; name: string; icon: LucideIcon; desc?: string; section: string; }

export function useCommandPalette(tools: ToolItem[], onSelect: (id: string) =>void, recentIds: string[] = []) {
  const { t } = useAppLocale();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() =>{
    const handler = (e: KeyboardEvent) =>{
      if ((e.metaKey || e.ctrlKey) && e.key === "k") { e.preventDefault(); setOpen((o) =>!o); setQuery(""); setIdx(0); }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handler);
    return () =>window.removeEventListener("keydown", handler);
  }, []);

  useEffect(() =>{ setIdx(0); }, [query]);

  const recentTools = recentIds
    .map((id) => tools.find((tool) => tool.id === id))
    .filter((tool): tool is ToolItem => Boolean(tool));
  const orderedTools = [...recentTools, ...tools.filter((tool) => !recentIds.includes(tool.id))];
  const filtered = orderedTools.filter((t) =>t.name.toLowerCase().includes(query.toLowerCase()) || (t.desc||'').toLowerCase().includes(query.toLowerCase()));
  const filtered2 = filtered.length ? filtered : tools;

  const handleKey = useCallback((e: React.KeyboardEvent) =>{
    if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) =>Math.min(i + 1, filtered2.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) =>Math.max(i - 1, 0)); }
    if (e.key === "Enter" && filtered2[idx]) { onSelect(filtered2[idx].id); setOpen(false); }
  }, [filtered2, idx, onSelect]);

  const modal = open ? (
    <div className="cmd-overlay" onClick={() =>setOpen(false)}>
      <div className="cmd-palette" onClick={(e) =>e.stopPropagation()}>
        <input ref={inputRef} autoFocus className="cmd-input" placeholder={t("searchPlaceholder")} value={query} onChange={(e) =>setQuery(e.target.value)} onKeyDown={handleKey} />
        <div className="cmd-list">
          {filtered2.map((t, i) =>(
            <button key={t.id} className={"cmd-item" + (i === idx ? " active" : "")} onClick={() =>{ onSelect(t.id); setOpen(false); }}>
              <span className="cmd-icon"><t.icon size={14} /></span>{t.name} {t.desc && <span style={{fontSize:11,color:'var(--text-muted)',marginLeft:8,flex:1,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{t.desc}</span>} <span className="cmd-badge">{t.section}</span>
            </button>
          ))}
        </div>
        <div className="cmd-hint">
          <span><kbd>↑↓</kbd> 選択</span>
          <span><kbd>Enter</kbd> 開く</span>
          <span><kbd>Esc</kbd> 閉じる</span>
        </div>
      </div>
    </div>
  ) : null;

  const hint = null;

  return { open, setOpen, modal, hint };
}
