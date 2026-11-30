import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Ico } from '../components/Ico';

// رسايل صغيرة بتظهر تحت وتختفي لوحدها (تم / حصلت مشكلة)
type Kind = 'ok' | 'error';
type Toast = { id: number; text: string; kind: Kind };
const Ctx = createContext<(text: string, kind?: Kind) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const seq = useRef(0);
  const show = useCallback((text: string, kind: Kind = 'ok') => {
    const id = ++seq.current;
    setList((l) => [...l.slice(-2), { id, text, kind }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), 3200);
  }, []);
  const value = useMemo(() => show, [show]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {list.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            <Ico e={t.kind === 'ok' ? '✅' : '⚠'} />
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
