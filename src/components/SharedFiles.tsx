import { useCallback, useEffect, useRef, useState } from "react";
import {
  Building2, Download, FileUp, RefreshCw, ShieldCheck, Trash2, Upload, Users, X,
} from "lucide-react";
import { useAppLocale } from "./useAppLocale";
import {
  clearIdentity,
  deleteSharedFile,
  downloadSharedFile,
  formatFileSize,
  getStoredAccessKey,
  getStoredCompany,
  getStoredDepartment,
  hasIdentity,
  listSharedFiles,
  storeIdentity,
  uploadSharedFile,
} from "../lib/sharedFiles";
import type { SharedFile } from "../lib/sharedFiles";

const MAX_FILE_BYTES = 10 * 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      resolve(result.split(",")[1] || "");
    };
    reader.onerror = () => reject(new Error("read error"));
    reader.readAsDataURL(file);
  });
}

export default function SharedFiles() {
  const { t } = useAppLocale();
  const [company, setCompany] = useState(getStoredCompany);
  const [department, setDepartment] = useState(getStoredDepartment);
  const [accessKey, setAccessKey] = useState(getStoredAccessKey);
  const [configured, setConfigured] = useState(hasIdentity);
  const [editing, setEditing] = useState(!hasIdentity());
  const [files, setFiles] = useState<SharedFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [disabled, setDisabled] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!hasIdentity()) return;
    setBusy(true);
    setError("");
    const result = await listSharedFiles(getStoredCompany(), getStoredDepartment());
    setBusy(false);
    if (result.disabled) {
      setDisabled(true);
      return;
    }
    if (!result.ok) {
      setError(result.error || "");
      return;
    }
    setFiles(result.files || []);
  }, []);

  useEffect(() => {
    if (configured) load();
  }, [configured, load]);

  const saveIdentity = useCallback(() => {
    const c = company.trim();
    const d = department.trim();
    if (!c || !d) {
      setError(t("shareIdentityError"));
      return;
    }
    storeIdentity(c, d, accessKey);
    setConfigured(true);
    setEditing(false);
    setError("");
  }, [company, department, accessKey, t]);

  const resetIdentity = useCallback(() => {
    clearIdentity();
    setConfigured(false);
    setEditing(true);
    setFiles([]);
    setCompany("");
    setDepartment("");
    setAccessKey("");
    setError("");
    setMessage("");
  }, []);

  const onPickFile = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file || !hasIdentity()) return;
    if (file.size > MAX_FILE_BYTES) {
      setError(t("shareFileTooLarge"));
      return;
    }
    setUploading(true);
    setError("");
    setMessage("");
    const dataBase64 = await readFileAsBase64(file);
    const result = await uploadSharedFile(
      getStoredCompany(),
      getStoredDepartment(),
      file.name,
      file.type || "application/octet-stream",
      Uint8Array.from(atob(dataBase64), (ch) => ch.charCodeAt(0))
    );
    setUploading(false);
    if (!result.ok) {
      setError(result.error || "");
      return;
    }
    setMessage(t("shareUploaded"));
    await load();
  }, [load, t]);

  const onDownload = useCallback(async (file: SharedFile) => {
    setError("");
    const result = await downloadSharedFile(file.id, getStoredCompany(), getStoredDepartment());
    if (!result.ok || !result.url) {
      setError(result.error || "");
      return;
    }
    try {
      const res = await fetch(result.url);
      if (!res.ok) {
        setError(t("shareDownloadFailed"));
        return;
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = file.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
    } catch {
      setError(t("shareDownloadFailed"));
    }
  }, [t]);

  const onDelete = useCallback(async (file: SharedFile) => {
    if (!window.confirm(t("shareDeleteConfirm", { name: file.fileName }))) return;
    setError("");
    const result = await deleteSharedFile(file.id, getStoredCompany(), getStoredDepartment());
    if (!result.ok) {
      setError(result.error || "");
      return;
    }
    await load();
  }, [load, t]);

  return (
    <section className="shared-files">
      <div className="shared-files-head">
        <div className="shared-files-title">
          <span className="shared-files-icon"><Users size={16} /></span>
          <div>
            <h2>{t("shareTitle")}</h2>
            <p>{t("shareDesc")}</p>
          </div>
        </div>
        {configured && (
          <button className="shared-files-edit" onClick={() => setEditing((prev) => !prev)}>
            <Building2 size={14} /> {t("shareEditIdentity")}
          </button>
        )}
      </div>

      {editing ? (
        <div className="shared-files-form">
          <div className="shared-files-inputs">
            <label>
              <span>{t("shareCompany")}</span>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder={t("shareCompanyPlaceholder")}
                maxLength={80}
              />
            </label>
            <label>
              <span>{t("shareDepartment")}</span>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder={t("shareDepartmentPlaceholder")}
                maxLength={80}
              />
            </label>
            <label className="shared-files-key">
              <span>{t("shareAccessKey")}</span>
              <input
                type="password"
                value={accessKey}
                onChange={(e) => setAccessKey(e.target.value)}
                placeholder={t("shareAccessKeyPlaceholder")}
                autoComplete="off"
              />
            </label>
          </div>
          <div className="shared-files-form-actions">
            <button className="shared-files-save" onClick={saveIdentity}>
              <ShieldCheck size={14} /> {t("shareSaveIdentity")}
            </button>
            {configured && (
              <button className="shared-files-cancel" onClick={() => setEditing(false)}>
                <X size={14} /> {t("close")}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="shared-files-body">
          {disabled ? (
            <p className="shared-files-note">{t("shareDisabled")}</p>
          ) : (
            <>
              <div className="shared-files-toolbar">
                <span className="shared-files-group">
                  {getStoredCompany()} <i>/</i> {getStoredDepartment()}
                </span>
                <span className="shared-files-actions">
                  <button className="shared-files-refresh" onClick={load} disabled={busy}>
                    <RefreshCw size={14} className={busy ? "spin" : ""} /> {t("shareRefresh")}
                  </button>
                  <button className="shared-files-upload" onClick={() => fileRef.current?.click()} disabled={uploading}>
                    {uploading ? <Upload size={14} className="spin" /> : <FileUp size={14} />} {t("shareUpload")}
                  </button>
                </span>
              </div>
              <input
                ref={fileRef}
                type="file"
                hidden
                onChange={onPickFile}
              />
              {error && <p className="shared-files-error">{error}</p>}
              {message && <p className="shared-files-ok">{message}</p>}
              <p className="shared-files-note"><ShieldCheck size={14} /> {t("shareAuditNote")}</p>
              <p className="shared-files-note"><ShieldCheck size={14} /> {t("shareDataResidency")}</p>
              {files.length === 0 ? (
                <p className="shared-files-empty">{t("shareEmpty")}</p>
              ) : (
                <ul className="shared-files-list">
                  {files.map((file) => (
                    <li key={file.id} className="shared-files-item">
                      <span className="shared-files-item-name" title={file.fileName}>{file.fileName}</span>
                      <span className="shared-files-item-meta">{formatFileSize(file.size)}</span>
                      <span className="shared-files-item-date">
                        {file.createdAt ? new Date(file.createdAt).toLocaleDateString() : ""}
                      </span>
                      <span className="shared-files-item-actions">
                        <button onClick={() => onDownload(file)} title={t("shareDownload")} aria-label={t("shareDownload")}>
                          <Download size={14} />
                        </button>
                        <button onClick={() => onDelete(file)} title={t("shareDelete")} aria-label={t("shareDelete")}>
                          <Trash2 size={14} />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <button className="shared-files-reset" onClick={resetIdentity}>
                {t("shareResetIdentity")}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
