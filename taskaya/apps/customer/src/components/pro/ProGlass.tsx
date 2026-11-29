import { Ionicons } from '@expo/vector-icons';
import { ComponentProps, ReactNode, useMemo } from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { tr } from '@/i18n';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts, Palette, rgba } from '@/theme';
import { Btn } from '@/components/pro/ProUI';
import { glassCard, GlassLayers, glassOn, WEB_GLASS } from '@/components/pro/glass';

type IconName = ComponentProps<typeof Ionicons>['name'];

export { glassCard, GlassLayers, glassOn, WEB_GLASS } from '@/components/pro/glass';

/** كارت زجاجي ثابت */
export function ProGlass({ children, style, on }: { children: ReactNode; style?: StyleProp<ViewStyle>; on?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[glassCard(c), WEB_GLASS, on && glassOn(c), style]}>
      <GlassLayers />
      {children}
    </View>
  );
}

function useSt() {
  const { c } = useTheme();
  return { c, st: useMemo(() => makeStyles(c), [c]) };
}

/** عنوان قسم هادي: أيقونة صغيرة + اسم + عدد */
export function ProSection({ icon, color, label, count }: { icon?: IconName; color?: string; label: string; count?: number }) {
  const { c, st } = useSt();
  const col = color ?? c.accentText;
  return (
    <View style={st.sec}>
      {icon ? (
        <View style={[st.secIcon, { backgroundColor: rgba(col, c.isDark ? 0.18 : 0.1) }]}>
          <Ionicons name={icon} size={14} color={col} />
        </View>
      ) : null}
      <Text style={st.secText}>{label}</Text>
      {count != null ? <Text style={st.secCount}>{count}</Text> : null}
    </View>
  );
}

/** بادج هادي (حالة / مراجعة): لون خفيف من غير إطار */
export function SoftBadge({ color, icon, label }: { color: string; icon?: IconName; label: string }) {
  const { c, st } = useSt();
  return (
    <View style={[st.badge, { backgroundColor: rgba(color, c.isDark ? 0.18 : 0.1) }]}>
      {icon ? <Ionicons name={icon} size={12} color={color} /> : null}
      <Text style={[st.badgeText, { color }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

/** حالة فاضية */
export function ProEmpty({ icon, title, sub, action }: { icon: IconName; title: string; sub?: string; action?: ReactNode }) {
  const { c, st } = useSt();
  return (
    <View style={st.empty}>
      <View style={st.emptyIcon}>
        <Ionicons name={icon} size={30} color={c.accentText} />
      </View>
      <Text style={st.emptyTitle}>{title}</Text>
      {sub ? <Text style={st.emptySub}>{sub}</Text> : null}
      {action ? <View style={st.emptyAction}>{action}</View> : null}
    </View>
  );
}

/** خطأ في التحميل + حاول تاني */
export function ProError({ onRetry }: { onRetry: () => void }) {
  const { c, st } = useSt();
  return (
    <ProGlass style={st.errCard}>
      <View style={st.errRow}>
        <View style={st.errIcon}>
          <Ionicons name="cloud-offline-outline" size={18} color={c.dangerText} />
        </View>
        <Text style={st.errText}>{tr('مقدرناش نجيب الطلبات — اتأكد من النت وحاول تاني.', "Couldn't load requests — check your connection.")}</Text>
      </View>
      <View style={st.errBtn}>
        <Btn title={tr('حاول تاني', 'Try again')} icon="refresh" kind="ghost" onPress={onRetry} />
      </View>
    </ProGlass>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    sec: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, marginBottom: 10, paddingHorizontal: 4 },
    secIcon: { width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
    secText: { fontFamily: fonts.bold, fontSize: 15, color: c.ink },
    secCount: { fontFamily: fonts.semibold, fontSize: 13, color: c.textSecondary },

    badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, maxWidth: 170 },
    badgeText: { fontFamily: fonts.semibold, fontSize: 11.5 },

    empty: { alignItems: 'center', marginTop: 36, gap: 10, paddingHorizontal: 20 },
    emptyIcon: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accentSoft, borderWidth: 1.5, borderColor: c.accentBorder },
    emptyTitle: { fontFamily: fonts.bold, fontSize: 17, color: c.ink, textAlign: 'center' },
    emptySub: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 21, color: c.textSecondary, textAlign: 'center' },
    emptyAction: { flexDirection: 'row', minWidth: 180, marginTop: 6 },

    errCard: { padding: 14, gap: 12, marginBottom: 12 },
    errRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    errIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: c.dangerBg },
    errText: { flex: 1, fontFamily: fonts.semibold, fontSize: 13.5, color: c.dangerText },
    errBtn: { flexDirection: 'row' },
  });
