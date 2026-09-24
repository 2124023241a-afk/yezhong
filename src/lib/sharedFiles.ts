const COMPANY_KEY = "ft-share-company";
const DEPARTMENT_KEY = "ft-share-department";
const ACCESS_KEY = "ft-share-access-key";

export interface SharedFile {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  uploader: string;
  createdAt: string;
}

export interface SharedFileResult {
  ok: boolean;
  disabled?: boolean;
  error?: string;
  id?: string;
  fileName?: string;
  size?: number;
  files?: SharedFile[];
  url?: string;
  mimeType?: string;
  createdAt?: string;
}

export function getStoredCompany(): string {
  return localStorage.getItem(COMPANY_KEY) || "";
}

export function getStoredDepartment(): string {
  return localStorage.getItem(DEPARTMENT_KEY) || "";
}

export function getStoredAccessKey(): string {
  return localStorage.getItem(ACCESS_KEY) || "";
}

export function storeIdentity(company: string, department: string, accessKey = ""): void {
  localStorage.setItem(COMPANY_KEY, company.trim().slice(0, 80));
  localStorage.setItem(DEPARTMENT_KEY, department.trim().slice(0, 80));
  localStorage.setItem(ACCESS_KEY, accessKey.trim());
}

export function clearIdentity(): void {
  localStorage.removeItem(COMPANY_KEY);
  localStorage.removeItem(DEPARTMENT_KEY);
  localStorage.removeItem(ACCESS_KEY);
}

export function hasIdentity(): boolean {
  return getStoredCompany() !== "" && getStoredDepartment() !== "";
}

async function request(path: string, init: RequestInit = {}): Promise<SharedFileResult> {
  try {
    const res = await fetch(path, init);
    const data = (await res.json().catch(() => ({}))) as SharedFileResult;
    if (!res.ok) {
      return { ok: false, error: data.error || "Shared file service unavailable" };
    }
    return data;
  } catch {
    return { ok: false, error: "Network error while accessing shared files" };
  }
}

function accessKey(): string {
  try {
    return localStorage.getItem(ACCESS_KEY) || "";
  } catch {
    return "";
  }
}

function accessHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const key = accessKey();
  return key ? { ...extra, "X-Shared-Files-Key": key } : extra;
}

export function listSharedFiles(company: string, department: string): Promise<SharedFileResult> {
  const params = new URLSearchParams({ company, department });
  return request(`/api/shared-files?${params.toString()}`, { headers: accessHeaders() });
}

export function uploadSharedFile(company: string, department: string, fileName: string, mimeType: string, data: Uint8Array): Promise<SharedFileResult> {
  let dataBase64 = "";
  const bytes = Array.from(data);
  for (let i = 0; i < bytes.length; i += 0x8000) {
    dataBase64 += String.fromCharCode(...bytes.slice(i, i + 0x8000));
  }
  return request("/api/shared-files", {
    method: "POST",
    headers: accessHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      company,
      department,
      fileName,
      mimeType,
      dataBase64: btoa(dataBase64),
      did: (() => {
        try {
          return localStorage.getItem("ft-analytics-did") || "";
        } catch {
          return "";
        }
      })(),
    }),
  });
}

export function downloadSharedFile(id: string, company: string, department: string): Promise<SharedFileResult> {
  const params = new URLSearchParams({ action: "download", id, company, department });
  return request(`/api/shared-files?${params.toString()}`, { headers: accessHeaders() });
}

export function deleteSharedFile(id: string, company: string, department: string): Promise<SharedFileResult> {
  const params = new URLSearchParams({ id, company, department });
  try {
    params.set("did", localStorage.getItem("ft-analytics-did") || "");
  } catch {
    // ignore
  }
  return request(`/api/shared-files?${params.toString()}`, {
    method: "DELETE",
    headers: accessHeaders(),
  });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
