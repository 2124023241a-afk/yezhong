import { useState } from "react";
import { useToast } from "../components/useToast";
import FileDropZone from "../components/FileDropZone";
import { excelConvert, downloadBlob, downloadText } from "../utils/converters";
import { useProConsumption } from "../components/useProConsumption";
import { trackEvent } from "../lib/analytics";

const T = [
  { id: "csv", label: "CSV" },
  { id: "json", label: "JSON" },
  { id: "xlsx", label: "XLSX" },
] as const;

export default function ExcelTools() {
  const { toast } = useToast();
  const consumePro = useProConsumption();
  const [f, setF] = useState<File | null>(null);
  const [t, setT] = useState<"csv" | "json" | "xlsx">("csv");
  const [p, setP] = useState(false);

  const h = async () => {
    if (!f) return;
    setP(true);
    try {
      const r = await excelConvert(f, t);
      if (typeof r.data === "string") {
        downloadText(r.data, r.filename);
      } else {
        downloadBlob(r.data, r.filename, r.mime);
      }
      consumePro();
      trackEvent("conversion_success", { tool: "excel" });
    } catch (e: any) {
      trackEvent("conversion_error", { tool: "excel" });
      toast("error", e.message);
    }
    setP(false);
  };

  return (
    <div className="tool-page">
      <h2>Excelツール</h2>
      <p>XLSX、CSV、JSON形式を相互変換します。</p>
      <FileDropZone accept=".xlsx,.xls,.csv" onFiles={(fs) => setF(fs[0])} label="スプレッドシートをここにドロップ" hint="XLSX, XLS, CSV" />
      {f && (
        <div style={{ marginTop: 14 }}>
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8 }}>選択中: {f.name}</p>
          <div style={{ display: "flex", gap: 6 }}>
            {T.map((x) => (
              <button
                key={x.id}
                onClick={() => setT(x.id)}
                style={{ background: t === x.id ? "var(--accent)" : "var(--surface)", margin: 0 }}
              >
                {x.label}
              </button>
            ))}
          </div>
          <button onClick={h} disabled={p} style={{ marginTop: 12 }}>
            {p ? "変換中..." : t.toUpperCase() + "に変換"}
          </button>
        </div>
      )}
    </div>
  );
}
