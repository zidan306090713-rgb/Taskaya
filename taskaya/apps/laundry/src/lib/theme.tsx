import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';

// ===== هوية تاسكاية: كحلي #0B1B3F + أزرق لافا #1F5BFF — الوضع الليلي كحلي =====
export type ThemeMode = 'light' | 'dark';

const BLUE = { main: '#1F5BFF', light: '#5C8DFF', dark: '#1645D9', deep: '#0B2A8F' };
const NAVY = '#0B1B3F';

function rgba(hex: string, a: number) {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function cssVars(mode: ThemeMode): Record<string, string> {
  const dk = mode === 'dark';
  return {
    '--accent': BLUE.main,
    '--accent-light': BLUE.light,
    '--accent-dark': BLUE.dark,
    '--accent-text': dk ? BLUE.light : BLUE.main,
    '--accent-soft': rgba(BLUE.main, dk ? 0.2 : 0.09),
    '--accent-border': rgba(BLUE.main, dk ? 0.55 : 0.4),
    '--accent-glow': rgba(BLUE.main, dk ? 0.28 : 0.16),

    '--navy': NAVY,
    '--bg': dk ? '#071230' : '#F4F6FA',
    '--bg1': dk ? '#0B1B3F' : '#FAFBFD',
    '--bg2': dk ? '#08153A' : '#F2F4F8',
    '--bg3': dk ? '#050E26' : '#F6F7FA',

    '--ink': dk ? '#EEF2FA' : NAVY,
    '--muted': dk ? '#9AA8C4' : '#5B6F8A',
    // زجاج زي ProviderRow في التطبيق
    '--glass': dk ? 'rgba(22,36,74,0.55)' : 'rgba(255,255,255,0.62)',
    '--glass-strong': dk ? 'rgba(18,31,66,0.88)' : 'rgba(255,255,255,0.9)',
    '--glass-border': dk ? 'rgba(255,255,255,0.10)' : rgba(BLUE.main, 0.12),
    '--field': dk ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.85)',
    '--field-border': dk ? 'rgba(255,255,255,0.12)' : '#DCE5F3',
    '--line': dk ? 'rgba(255,255,255,0.08)' : rgba(NAVY, 0.08),
    '--placeholder': dk ? '#6B7A99' : '#A5B6CD',
    '--shadow': dk ? 'rgba(0,0,0,0.28)' : 'rgba(11,27,63,0.08)',
    '--star': dk ? BLUE.light : BLUE.main,
    '--star-glow': dk ? rgba(BLUE.light, 0.45) : 'rgba(255,255,255,0)',
    '--switch-off': dk ? 'rgba(255,255,255,0.18)' : rgba(NAVY, 0.16),

    // أسطح صلبة (الكروت) + الشريط الجانبي الكحلي (ثابت في الوضعين)
    '--surface': dk ? '#0E1C42' : '#FFFFFF',
    '--surface-2': dk ? '#12234F' : '#F7F9FC',
    '--surface-border': dk ? 'rgba(255,255,255,0.08)' : 'rgba(11,27,63,0.07)',
    '--side-bg': dk ? '#050D24' : NAVY,
    '--side-ink': '#E9EEFA',
    '--side-muted': '#8D9AC0',
    '--side-line': 'rgba(255,255,255,0.08)',
    '--side-hover': 'rgba(255,255,255,0.06)',
    '--shadow-lg': dk ? '0 24px 60px rgba(0,0,0,0.45)' : '0 24px 60px rgba(11,27,63,0.16)',
    '--shadow-sm': dk ? '0 1px 2px rgba(0,0,0,0.3)' : '0 1px 2px rgba(11,27,63,0.05), 0 4px 14px rgba(11,27,63,0.05)',
    '--warn': dk ? '#FBBF24' : '#B45309',
    '--warn-soft': dk ? 'rgba(251,191,36,0.12)' : 'rgba(217,119,6,0.09)',
    '--ok-soft': dk ? 'rgba(74,222,128,0.12)' : 'rgba(21,128,61,0.08)',

    '--ok': dk ? '#4ADE80' : '#15803D',
    '--danger': dk ? '#F87171' : '#DC2626',
    '--danger-soft': dk ? 'rgba(248,113,113,0.12)' : 'rgba(220,38,38,0.07)',
    '--danger-border': dk ? 'rgba(248,113,113,0.35)' : 'rgba(220,38,38,0.28)',
  };
}

type ThemeCtx = { mode: ThemeMode; toggle: () => void };
const Ctx = createContext<ThemeCtx>({ mode: 'light', toggle: () => {} });
const KEY = 'taskaya-laundry-theme';

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      /* مش مشكلة */
    }
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useLayoutEffect(() => {
    const root = document.documentElement;
    for (const [k, v] of Object.entries(cssVars(mode))) root.style.setProperty(k, v);
    root.dataset.theme = mode;
    root.style.colorScheme = mode;
    try {
      localStorage.setItem(KEY, mode);
    } catch {
      /* مش مشكلة */
    }
  }, [mode]);

  const value = useMemo(() => ({ mode, toggle: () => setMode((m) => (m === 'dark' ? 'light' : 'dark')) }), [mode]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);
