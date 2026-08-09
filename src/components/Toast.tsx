import { createContext, useContext, useState, useCallback } from 'react';

type ToastType = 'success' | 'error' | 'info';

interface ToastItem { id: number; type: ToastType; message: string; }

const ToastCtx = createContext<{ toast: (type: ToastType, msg: string) =>void }>({ toast: () =>{} });
export const useToast = () =>useContext(ToastCtx);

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
      <div className='toast-container'>
        {items.map((i) =><div key={i.id} className={'toast toast-'+i.type}>{icons[i.type]} {i.message}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}
