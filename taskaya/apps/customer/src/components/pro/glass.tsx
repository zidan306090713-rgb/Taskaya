import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Platform, ViewStyle } from 'react-native';
import { useTheme } from '@/providers/ThemeProvider';
import type { Palette } from '@/theme';

export const WEB_GLASS =
  Platform.OS === 'web'
    ? ({ backdropFilter: 'blur(14px) saturate(160%)', WebkitBackdropFilter: 'blur(14px) saturate(160%)', transition: 'border-color .2s ease, box-shadow .2s ease' } as any)
    : null;

/** قيم الكارت الزجاجي (نفس ProviderRow بالظبط) — حواف 24 */
export const glassCard = (c: Palette): ViewStyle => ({
  borderRadius: 24,
  backgroundColor: c.isDark ? 'rgba(30,36,52,0.55)' : Platform.OS === 'android' ? 'rgba(255,255,255,0.86)' : 'rgba(255,255,255,0.5)',
  borderWidth: 1,
  borderColor: c.isDark ? 'rgba(255,255,255,0.12)' : Platform.OS === 'android' ? c.accentBorder : 'rgba(255,255,255,0.9)',
  shadowColor: c.shadow,
  shadowOpacity: c.isDark ? 0.22 : 0.1,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 6 },
  elevation: 0,
});

/** المختار / الهوفر: إطار بلون التطبيق + ظل خفيف */
export const glassOn = (c: Palette): ViewStyle => ({ borderColor: c.accent, shadowOpacity: c.isDark ? 0.32 : 0.2 });

/** خلفية الحاجات الصغيرة جوه الكارت (زرار ghost / خانة / تفاصيل) */
export const ghostBg = (c: Palette) => (c.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.6)');
export const ghostBorder = (c: Palette) => (c.isDark ? 'rgba(255,255,255,0.14)' : c.accentBorder);

export const WEB_PRESS = Platform.OS === 'web' ? ({ outlineStyle: 'none', cursor: 'pointer' } as any) : null;

/** طبقات الزجاج (بلور iOS + لمعة خفيفة) — تتحط أول حاجة جوه الكارت */
export function GlassLayers({ radius = 24 }: { radius?: number }) {
  const { c } = useTheme();
  const sheen = c.isDark ? (['rgba(255,255,255,0.08)', 'rgba(255,255,255,0)'] as const) : (['rgba(255,255,255,0.7)', 'rgba(255,255,255,0)'] as const);
  return (
    <>
      {Platform.OS === 'ios' ? (
        <BlurView intensity={28} tint={c.isDark ? 'dark' : 'light'} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: radius, overflow: 'hidden' }} />
      ) : null}
      <LinearGradient colors={sheen} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '55%', borderTopLeftRadius: radius, borderTopRightRadius: radius, pointerEvents: 'none' }} />
    </>
  );
}

