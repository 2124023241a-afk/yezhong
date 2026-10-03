const ENDPOINT = (import.meta.env.VITE_ANALYTICS_ENDPOINT as string | undefined) || "/api/analytics";
const ENABLED = import.meta.env.VITE_ANALYTICS_ENABLED === "1" || /^https:\/\//i.test(ENDPOINT);
const EVENT_KEY = "ft-analytics-events-v1";
const DID_KEY = "ft-analytics-did";

interface AnalyticsEvent {
  name: string;
  ts: string;
  did: string;
  [key: string]: string | number | boolean | undefined;
}

function readLog(): AnalyticsEvent[] {
  try {
    const raw = localStorage.getItem(EVENT_KEY);
    return raw ? (JSON.parse(raw) as AnalyticsEvent[]) : [];
  } catch {
    return [];
  }
}

function deviceId(): string {
  let did = "";
  try {
    did = localStorage.getItem(DID_KEY) || "";
    if (!did) {
      did = "dev-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
      localStorage.setItem(DID_KEY, did);
    }
  } catch {
    did = did || "dev-" + Math.random().toString(36).slice(2, 12);
  }
  return did;
}

export function trackEvent(name: string, payload: Record<string, string | number | boolean> = {}): void {
  const event: AnalyticsEvent = { name, ts: new Date().toISOString(), did: deviceId(), ...payload };
  try {
    const next = readLog().concat(event).slice(-200);
    localStorage.setItem(EVENT_KEY, JSON.stringify(next));
  } catch {
    // Analytics must never break the product flow.
  }
  if (!ENABLED) return;
  try {
    const body = JSON.stringify(event);
    if (navigator.sendBeacon) {
      navigator.sendBeacon(ENDPOINT, new Blob([body], { type: "application/json" }));
    } else {
      fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      }).catch(() => {});
    }
  } catch {
    // Analytics must never break the product flow.
  }
}

export function getAnalyticsEvents(): AnalyticsEvent[] {
  return readLog();
}

export function clearAnalyticsEvents(): void {
  localStorage.removeItem(EVENT_KEY);
}
