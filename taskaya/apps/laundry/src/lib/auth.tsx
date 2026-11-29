import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { isLaundryAccount, onSessionChange, signOut, type Session } from './data';

// الدخول للمغاسل بس (user_metadata.role === 'provider') — أي حساب تاني بيتعمله خروج + رسالة
type AuthState = { loading: boolean; session: Session | null; denied: boolean };
const initial: AuthState = { loading: true, session: null, denied: false };
const Ctx = createContext<AuthState>(initial);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(initial);

  useEffect(
    () =>
      onSessionChange((session) => {
        if (!session) {
          setState((s) => ({ loading: false, session: null, denied: s.denied }));
          return;
        }
        if (!isLaundryAccount(session)) {
          setState({ loading: false, session: null, denied: true });
          void signOut();
          return;
        }
        setState({ loading: false, session, denied: false });
      }),
    [],
  );

  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
export const useUid = () => useContext(Ctx).session?.user.id ?? '';
