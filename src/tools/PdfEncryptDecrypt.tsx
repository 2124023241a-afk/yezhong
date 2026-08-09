import { useState } from "react";
import { useToast } from "../components/Toast";
import FileDropZone from "../components/FileDropZone";
import { pdfEncrypt, pdfDecrypt, downloadBlob } from "../utils/converters";

type Mode = "encrypt" | "decrypt";

export default function PdfEncryptDecrypt() {
  const { toast } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<Mode>("encrypt");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  const handle = async () => {
    if (!file) { toast("error", "Select a PDF file first"); return; }
    if (!password) { toast("error", mode === "encrypt" ? "Set a password" : "Enter the PDF password"); return; }
    if (mode === "encrypt" && password !== confirm) { toast("error", "Passwords do not match"); return; }
    setBusy(true);
    try {
      const data = mode === "encrypt"
        ? await pdfEncrypt(file, password)
        : await pdfDecrypt(file, password);
      const name = file.name.replace(/\.pdf$/i, "") + (mode === "encrypt" ? "_encrypted.pdf" : "_decrypted.pdf");
      downloadBlob(data, name, "application/pdf");
      toast("success", mode === "encrypt" ? "PDF encrypted!" : "PDF decrypted!");
    } catch (e: any) {
      toast("error", e.message || "Operation failed");
    }
    setBusy(false);
  };

  return (
    <div className="tool-page">
      <h2>PDF Encrypt / Decrypt</h2>
      <p>Protect PDFs with a password or remove an existing password. Everything stays in your browser.</p>
      <div className="mode-switch">
        <button className={mode === "encrypt" ? "active" : ""} onClick={() => { setMode("encrypt"); setConfirm(""); }}>Encrypt</button>
        <button className={mode === "decrypt" ? "active" : ""} onClick={() => setMode("decrypt")}>Decrypt</button>
      </div>
      <FileDropZone
        accept=".pdf"
        onFiles={(fs) => setFile(fs[0])}
        label="Drop PDF here"
        hint={mode === "encrypt" ? "Output will be password-protected" : "Choose a password-protected PDF"}
      />
      {file && (
        <div className="tool-controls">
          <p className="selected-file">{file.name} ({(file.size / 1024 / 1024).toFixed(1)} MB)</p>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === "encrypt" ? "Set password" : "Enter password"} />
          {mode === "encrypt" && (
            <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Confirm password" />
          )}
          <button onClick={handle} disabled={busy}>{busy ? "Processing..." : mode === "encrypt" ? "Encrypt PDF" : "Decrypt PDF"}</button>
        </div>
      )}
    </div>
  );
}
