import type { InvoiceFields, InvoiceItem } from "./types";
import { normalizeKeyValue } from "./ledger.ts";

const ISSUER_MASTER_FIELDS = [
  "registrationNumber",
  "paymentMethod",
  "bankInfo",
  "notes",
  "itemName",
  "category",
] as const;

export type IssuerMasterField = (typeof ISSUER_MASTER_FIELDS)[number];

export interface IssuerProfile {
  issuer: string;
  registrationNumber?: string;
  paymentMethod?: string;
  bankInfo?: string;
  notes?: string;
  itemName?: string;
  category?: string;
  count: number;
  lastSeen: string;
  clientId?: string;
}

export function profileFromItem(item: InvoiceItem, now = new Date().toISOString()): IssuerProfile | null {
  const issuer = (item.fields.issuer || "").trim();
  if (!issuer) return null;
  const profile: IssuerProfile = {
    issuer,
    count: 1,
    lastSeen: now,
    clientId: item.clientId,
  };
  for (const field of ISSUER_MASTER_FIELDS) {
    const value = (item.fields[field] || "").trim();
    if (value) profile[field] = value;
  }
  return profile;
}

export function findIssuerProfile(
  profiles: IssuerProfile[],
  issuer: string,
  clientId?: string
): IssuerProfile | undefined {
  const key = normalizeKeyValue(issuer);
  if (!key) return undefined;
  return profiles.find(
    (profile) => profile.clientId === clientId && normalizeKeyValue(profile.issuer) === key
  );
}

export function applyIssuerProfile(
  fields: InvoiceFields,
  profile: IssuerProfile
): { fields: InvoiceFields; applied: IssuerMasterField[] } {
  const next = { ...fields };
  const applied: IssuerMasterField[] = [];
  for (const field of ISSUER_MASTER_FIELDS) {
    const value = (profile[field] || "").trim();
    if (value && !(next[field] || "").trim()) {
      next[field] = value;
      applied.push(field);
    }
  }
  return { fields: next, applied };
}

export function upsertIssuerProfile(
  profiles: IssuerProfile[],
  item: InvoiceItem,
  now = new Date().toISOString()
): IssuerProfile[] {
  const fresh = profileFromItem(item, now);
  if (!fresh) return profiles;
  const existing = findIssuerProfile(profiles, fresh.issuer, item.clientId);
  if (!existing) return [...profiles, fresh];
  const merged: IssuerProfile = { ...existing, count: existing.count + 1, lastSeen: now };
  for (const field of ISSUER_MASTER_FIELDS) {
    const value = fresh[field];
    if (value) merged[field] = value;
  }
  return profiles.map((profile) => (profile === existing ? merged : profile));
}

export function deleteIssuerProfile(
  profiles: IssuerProfile[],
  issuer: string,
  clientId?: string
): IssuerProfile[] {
  const key = normalizeKeyValue(issuer);
  return profiles.filter(
    (profile) => !(profile.clientId === clientId && normalizeKeyValue(profile.issuer) === key)
  );
}
