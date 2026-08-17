const ENDPOINT = (import.meta.env.VITE_ANALYTICS_ENDPOINT as string | undefined) || "";
const ENABLED = import.meta.env.VITE_ANALYTICS_ENABLED === "1" || /^https:\/\//i.test(ENDPOINT);
const EVENT_KEY = "ft-analytics-events-v1";

interface AnalyticsEvent {
  name: string;
  ts: string;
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

export function trackEvent(name: string, payload: Record<string, string | number | boolean> = {}): void {
  const event: AnalyticsEvent = { name, ts: new Date().toISOString(), ...payload };
  const next = readLog().concat(event).slice(-200);
  localStorage.setItem(EVENT_KEY, JSON.stringify(next));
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
