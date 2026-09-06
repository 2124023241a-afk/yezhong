// 横断取引先マスタ: 会社情報をアカウント単位で端内保存し、全ボードで共通利用する。
// 版式学習(issuerMaster)とは別に、住所・連絡先・備考を持つ業務マスタとして機能する。

export interface Customer {
  id: string;
  name: string;
  address: string;
  email: string;
  phone: string;
  notes: string;
  createdAt: number;
}

const KEY = "gyoshuai.customers.v1";

function safeStr(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function isCustomer(v: unknown): v is Customer {
  if (!v || typeof v !== "object") return false;
  const c = v as Record<string, unknown>;
  return typeof c.id === "string" && typeof c.name === "string";
}

export function loadCustomers(): Customer[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isCustomer) : [];
  } catch {
    return [];
  }
}

export function saveCustomers(customers: Customer[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(customers));
  } catch (err) {
    console.error("saveCustomers failed", err);
  }
}

function newId(): string {
  return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function upsertCustomer(
  name: string,
  extra?: Partial<Pick<Customer, "address" | "email" | "phone" | "notes">>
): Customer {
  const customers = loadCustomers();
  const clean = safeStr(name).trim();
  const existing = customers.find((c) => c.name === clean);
  if (existing) {
    if (extra) {
      Object.assign(existing, {
        address: extra.address ?? existing.address,
        email: extra.email ?? existing.email,
        phone: extra.phone ?? existing.phone,
        notes: extra.notes ?? existing.notes,
      });
    }
    saveCustomers(customers);
    return existing;
  }
  const customer: Customer = {
    id: newId(),
    name: clean,
    address: extra?.address ?? "",
    email: extra?.email ?? "",
    phone: extra?.phone ?? "",
    notes: extra?.notes ?? "",
    createdAt: Date.now(),
  };
  customers.push(customer);
  saveCustomers(customers);
  return customer;
}

// 帳票で出現した取引先名をマスタへ自動追記（連絡先が未入力の場合は上書きしない）。
export function syncCustomerFromIssuer(name: string): void {
  if (!name) return;
  const customers = loadCustomers();
  const existing = customers.find((c) => c.name === name);
  if (!existing) {
    upsertCustomer(name);
  }
}

export function deleteCustomer(id: string): void {
  saveCustomers(loadCustomers().filter((c) => c.id !== id));
}

export function findCustomer(name: string): Customer | undefined {
  return loadCustomers().find((c) => c.name === name);
}