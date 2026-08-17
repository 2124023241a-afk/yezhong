import { createContext, useContext } from "react";

export type ToastType = "success" | "error" | "info";

export interface ToastItem {
  id: number;
  type: ToastType;
  message: string;
}

export const ToastCtx = createContext<{ toast: (type: ToastType, msg: string) => void }>({
  toast: () => {},
});

export function useToast() {
  return useContext(ToastCtx);
}
