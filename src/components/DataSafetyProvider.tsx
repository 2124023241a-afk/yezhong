import { useCallback, useEffect, useMemo, useState } from "react";
import BackupAllModal from "./BackupAllModal";
import { DataSafetyContext, type DataSafetyContextValue } from "./DataSafetyContext";
import {
  checkStorageHealth,
  summarizeDataSafety,
  type StorageHealth,
} from "../lib/storageHealth";

export default function DataSafetyProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [health, setHealth] = useState<StorageHealth | null>(null);

  const refresh = useCallback(async () => {
    setHealth(await checkStorageHealth());
  }, []);

  useEffect(() => {
    void refresh();
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [refresh]);

  const openDataSafety = useCallback(() => {
    setOpen(true);
    void refresh();
  }, [refresh]);

  const closeDataSafety = useCallback(() => {
    setOpen(false);
    void refresh();
  }, [refresh]);

  const onHealthChange = useCallback((next: StorageHealth) => setHealth(next), []);
  const status = summarizeDataSafety(health);
  const value = useMemo<DataSafetyContextValue>(
    () => ({ openDataSafety, closeDataSafety, status, refresh }),
    [closeDataSafety, openDataSafety, refresh, status]
  );

  return (
    <DataSafetyContext.Provider value={value}>
      {children}
      {open && (
        <BackupAllModal
          onClose={closeDataSafety}
          onRestored={() => window.location.reload()}
          onHealthChange={onHealthChange}
        />
      )}
    </DataSafetyContext.Provider>
  );
}
