import { useCallback, useEffect, useRef } from "react";

export type PersistStatus = "pending" | "saving" | "saved" | "error";

// IndexedDB への永続化をデバウンスする共有フック。
// 呼び出しごとに独立したタイマーを持ち（同時更新で互いを上書きしない）、
// アンマウント時に最新値を確実に書き込む（タブを閉じても最後の変更を保存）。
export function useDebouncedPersist<T>(
  dataReady: boolean,
  value: T,
  persist: (value: T) => void | Promise<void>,
  delay = 120,
  onStatusChange?: (status: PersistStatus) => void
): () => void {
  const valueRef = useRef(value);
  valueRef.current = value;
  const dataReadyRef = useRef(dataReady);
  dataReadyRef.current = dataReady;
  const persistRef = useRef(persist);
  persistRef.current = persist;
  const statusCallbackRef = useRef(onStatusChange);
  statusCallbackRef.current = onStatusChange;
  const attemptRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const persistTracked = useCallback((snapshot: T, attempt: number): void => {
    statusCallbackRef.current?.("saving");
    void Promise.resolve()
      .then(() => persistRef.current(snapshot))
      .then(() => {
        if (mountedRef.current && attempt === attemptRef.current) {
          statusCallbackRef.current?.("saved");
        }
      })
      .catch((error: unknown) => {
        console.warn("Debounced persistence failed", error);
        if (mountedRef.current && attempt === attemptRef.current) {
          statusCallbackRef.current?.("error");
        }
      });
  }, []);

  useEffect(() => {
    if (!dataReady) return;
    const attempt = ++attemptRef.current;
    const tracked = statusCallbackRef.current !== undefined;
    if (tracked) statusCallbackRef.current?.("pending");
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      if (tracked) persistTracked(valueRef.current, attempt);
      else persistRef.current(valueRef.current);
    }, delay);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [dataReady, value, persist, delay, persistTracked]);
  useEffect(
    () => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
        if (timerRef.current !== null) {
          window.clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        if (dataReadyRef.current) {
          const result = persist(valueRef.current);
          if (result instanceof Promise) {
            void result.catch((error: unknown) => console.warn("Debounced persistence flush failed", error));
          }
        }
      };
    },
    [persist]
  );

  return useCallback(() => {
    if (!dataReadyRef.current) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (statusCallbackRef.current) {
      persistTracked(valueRef.current, ++attemptRef.current);
    } else {
      persistRef.current(valueRef.current);
    }
  }, [persistTracked]);
}
