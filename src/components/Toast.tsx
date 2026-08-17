import { useState, useCallback } from 'react';
import { ToastCtx } from './useToast';
import type { ToastItem, ToastType } from './useToast';

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const toast = useCallback((type: ToastType, msg: string) =>{
    const id = Date.now();
    setItems((p) =>[...p, { id, type, message: msg }]);
    setTimeout(() =>setItems((p) =>p.filter((i) =>i.id !== id)), 3500);
  }, []);
  const icons: Record<ToastType, string>= { success: '', error: '', info: '' };
  return (
    <ToastCtx.Provider value={{ toast }}>
      {children}
      <div className='toast-container' role="status" aria-live="polite">
        {items.map((i) =><div key={i.id} className={'toast toast-'+i.type}>{icons[i.type]} {i.message}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}
