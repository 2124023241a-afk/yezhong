import { createContext, useContext } from "react";
import type { DataSafetyStatus } from "../lib/storageHealth";

export interface DataSafetyContextValue {
  openDataSafety: () => void;
  closeDataSafety: () => void;
  status: DataSafetyStatus;
  refresh: () => Promise<void>;
}

export const DataSafetyContext = createContext<DataSafetyContextValue | null>(null);

export function useDataSafety(): DataSafetyContextValue {
  const value = useContext(DataSafetyContext);
  if (!value) throw new Error("useDataSafety must be used within DataSafetyProvider");
  return value;
}
