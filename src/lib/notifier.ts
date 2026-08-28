// 端内通知（ブラウザ Notification）。サーバー不要・端末内の期限管理から通知する。

export function notificationsSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function notificationsEnabled(): boolean {
  return notificationsSupported() && window.Notification.permission === "granted";
}

export async function requestNotifications(): Promise<boolean> {
  if (!notificationsSupported()) return false;
  if (window.Notification.permission === "granted") return true;
  try {
    const p = await window.Notification.requestPermission();
    return p === "granted";
  } catch {
    return false;
  }
}

export function notify(title: string, body?: string): void {
  if (!notificationsEnabled()) return;
  try {
    new Notification(title, { body });
  } catch {}
}

const PREFIX = "ft-notified-";

export function shouldNotify(key: string, minIntervalMs = 24 * 60 * 60 * 1000): boolean {
  try {
    const last = parseInt(localStorage.getItem(PREFIX + key) || "0", 10) || 0;
    return Date.now() - last > minIntervalMs;
  } catch {
    return true;
  }
}

export function markNotified(key: string): void {
  try {
    localStorage.setItem(PREFIX + key, String(Date.now()));
  } catch {}
}