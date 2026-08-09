import { useState, useEffect, useCallback, useRef } from "react";
import type { LucideIcon } from "lucide-react";

interface ToolItem { id: string; name: string; icon: LucideIcon; desc?: string; section: string; }

export function useCommandPalette(tools: ToolItem[], onSelect: (id: string) =>void) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const isMac = navigator.platform.includes("Mac");

  useEffect(() =>{
    const handler = (e: KeyboardEvent) =>{
      if ((e.metaKey || e.ctrlKey) && e.key === "k") { e.preventDefault(); setOpen((o) =>!o); setQuery(""); setIdx(0); }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handler);
    return () =>window.removeEventListener("keydown", handler);
  }, []);

  useEffect(() =>{ setIdx(0); }, [query]);

  const filtered = tools.filter((t) =>t.name.toLowerCase().includes(query.toLowerCase()) || (t.desc||'').toLowerCase().includes(query.toLowerCase()));
  const filtered2 = filtered.length ? filtered : tools;

  const handleKey = useCallback((e: React.KeyboardEvent) =>{
    if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) =>Math.min(i + 1, filtered2.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) =>Math.max(i - 1, 0)); }
    if (e.key === "Enter" && filtered2[idx]) { onSelect(filtered2[idx].id); setOpen(false); }
  }, [filtered2, idx, onSelect]);

  const modal = open ? (
    <div className="cmd-overlay" onClick={() =>setOpen(false)}>
      <div className="cmd-palette" onClick={(e) =>e.stopPropagation()}>
        <input ref={inputRef} autoFocus className="cmd-input" placeholder="Search tools..." value={query} onChange={(e) =>setQuery(e.target.value)} onKeyDown={handleKey} />
        <div className="cmd-list">
          {filtered2.map((t, i) =>(
            <button key={t.id} className={"cmd-item" + (i === idx ? " active" : "")} onClick={() =>{ onSelect(t.id); setOpen(false); }}>
              <span className="cmd-icon"><t.icon size={15} /></span>{t.name} {t.desc && <span style={{fontSize:11,color:'var(--text-muted)',marginLeft:8,flex:1,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{t.desc}</span>} <span className="cmd-badge">{t.section}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  ) : null;

  const hint = <span style={{ position: "fixed", bottom: 12, left: 12, fontSize: 11, color: "var(--text-muted)", zIndex: 99, opacity: 0.5 }}>{isMac ? "K" : "Ctrl+K"} Search</span>;

  return { open, setOpen, modal, hint };
}
