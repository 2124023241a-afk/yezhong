import { useEffect, useRef } from "react";

// IndexedDB への永続化をデバウンスする共有フック。
// 呼び出しごとに独立したタイマーを持ち（同時更新で互いを上書きしない）、
// アンマウント時に最新値を確実に書き込む（タブを閉じても最後の変更を保存）。
export function useDebouncedPersist<T>(
  dataReady: boolean,
  value: T,
  persist: (value: T) => void,
  delay = 120
): void {
  const valueRef = useRef(value);
  valueRef.current = value;
  const dataReadyRef = useRef(dataReady);
  dataReadyRef.current = dataReady;
  useEffect(() => {
    if (!dataReady) return;
    const timer = window.setTimeout(() => persist(valueRef.current), delay);
    return () => window.clearTimeout(timer);
  }, [dataReady, value, persist, delay]);
  useEffect(
    () => () => {
      if (dataReadyRef.current) persist(valueRef.current);
    },
    [persist]
  );
}