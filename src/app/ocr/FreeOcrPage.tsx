import { useRef, useState } from "react";
import { ArrowRight, Camera, LoaderCircle, ScanText, Upload } from "lucide-react";
import { ocrBoardDocument, type BoardOcrResult } from "../../lib/boardOcr";
import { useAppLocale } from "../../components/useAppLocale";
import { useToast } from "../../components/useToast";

// 無料の請求書・領収書OCR（登録不要・端末内・アップロードなし）。
// 価値をすぐ体感してもらい、業種ボードへ誘導するファネルの最上部。
export default function FreeOcrPage() {
  const { t } = useAppLocale();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BoardOcrResult | null>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handle = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const r = await ocrBoardDocument(file);
      setResult(r);
    } catch (err) {
      console.error(err);
      toast("error", t("freeOcrError"));
    } finally {
      setBusy(false);
      if (camRef.current) camRef.current.value = "";
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const confidence = (key: keyof BoardOcrResult["fields"]) =>
    Math.round((result?.confidence[key] ?? 0) * 100);

  const yenValue = (value: string) => {
    const amount = Number.parseInt(value.replace(/[^\d]/g, ""), 10);
    return Number.isFinite(amount) && amount > 0 ? amount.toLocaleString("ja-JP") + "円" : value || "—";
  };

  return (
    <div className="free-ocr">
      <div className="free-ocr-hero">
        <span className="free-ocr-kicker"><ScanText size={14} /> {t("freeOcrKicker")}</span>
        <h1>{t("freeOcrTitle")}</h1>
        <p>{t("freeOcrDesc")}</p>
        <div className="free-ocr-tags">
          <span>{t("freeOcrTagNoReg")}</span>
          <span>{t("freeOcrTagOnDevice")}</span>
          <span>{t("freeOcrTagInstant")}</span>
        </div>
      </div>

      <div className="free-ocr-body">
        <div className="free-ocr-upload" onClick={() => fileRef.current?.click()}>
          {busy ? <LoaderCircle size={24} className="spin" /> : <Upload size={24} />}
          <strong>{busy ? t("freeOcrBusy") : t("freeOcrDrop")}</strong>
          <small>{t("freeOcrSupported")}</small>
          <button type="button" className="cons-capture-btn" onClick={(e) => { e.stopPropagation(); camRef.current?.click(); }}>
            <Camera size={14} /> {t("freeOcrCapture")}
          </button>
          <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void handle(e.target.files)} />
          <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden onChange={(e) => void handle(e.target.files)} />
        </div>

        {result && (
          <div className="free-ocr-result">
            <div className="free-ocr-result-grid">
              <div className="free-ocr-field"><small>{t("freeOcrDocType")}</small><strong>{result.fields.docType !== "unknown" ? result.fields.docType : "—"}</strong></div>
              <div className="free-ocr-field"><small>{t("issuer")} · {confidence("issuer")}%</small><strong>{result.clientName || result.fields.issuer || "—"}</strong></div>
              <div className="free-ocr-field"><small>{t("issueDate")} · {confidence("issueDate")}%</small><strong>{result.date || result.fields.issueDate || "—"}</strong></div>
              <div className="free-ocr-field"><small>{t("freeOcrNumber")}</small><strong>{result.fields.invoiceNumber || result.fields.receiptNumber || "—"}</strong></div>
              <div className="free-ocr-field"><small>{t("freeOcrRegistration")}</small><strong>{result.fields.registrationNumber || "—"}</strong></div>
              <div className="free-ocr-field"><small>{t("freeOcrSubtotal")}</small><strong>{yenValue(result.fields.subtotal)}</strong></div>
              <div className="free-ocr-field"><small>{t("freeOcrTax")}</small><strong>{yenValue(result.fields.tax)}</strong></div>
              <div className="free-ocr-field"><small>{t("total")} · {confidence("total")}%</small><strong>{result.amount ? result.amount.toLocaleString("ja-JP") + "円" : "—"}</strong></div>
              <div className="free-ocr-field"><small>{t("freeOcrTaxIncluded")}</small><strong>{result.fields.taxIncluded || result.fields.taxRate || "—"}</strong></div>
              <div className="free-ocr-field"><small>{t("freeOcrItem")}</small><strong>{result.fields.itemName || "—"}</strong></div>
              <div className="free-ocr-field"><small>{t("freeOcrPayment")}</small><strong>{result.fields.paymentMethod || "—"}</strong></div>
              <div className="free-ocr-field"><small>{t("notes")}</small><strong>{result.notes || "—"}</strong></div>
            </div>
            <div className="free-ocr-audit">
              <span>{t("freeOcrSourceMap")}: {t("freeOcrSourceAvailable", {
                done: Object.keys(result.sourcePositions).length,
                total: Object.values(result.fields).filter(Boolean).length,
              })}</span>
            </div>
            {result.text && (
              <details className="free-ocr-text">
                <summary>{t("freeOcrRawText")}</summary>
                <pre>{result.text}</pre>
              </details>
            )}
          </div>
        )}
      </div>

      <div className="free-ocr-cta">
        <h2>{t("freeOcrCtaTitle")}</h2>
        <p>{t("freeOcrCtaDesc")}</p>
        <div className="free-ocr-cta-actions">
          <a className="btn-primary" href="#/invoice"><ArrowRight size={14} /> {t("freeOcrCtaLedger")}</a>
          <a className="btn-secondary" href="#/pricing">{t("freeOcrCtaBoards")}</a>
        </div>
      </div>
    </div>
  );
}
