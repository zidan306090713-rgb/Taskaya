import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { cloneElement, ComponentProps, isValidElement, ReactElement, ReactNode, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlowBg } from '@/components/home/GlowBg';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts, Palette } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

const WEB_FROST = Platform.OS === 'web' ? ({ backdropFilter: 'blur(18px) saturate(170%)', WebkitBackdropFilter: 'blur(18px) saturate(170%)' } as any) : null;
const WEB_PRESS = Platform.OS === 'web' ? ({ outlineStyle: 'none', cursor: 'pointer', transition: 'background-color .2s ease, border-color .2s ease' } as any) : null;

function useStyles() {
  const { c } = useTheme();
  return { c, st: useMemo(() => makeStyles(c), [c]) };
}

/**
 * هيكل صفحات مقدم الخدمة (نفس الرئيسية/طلباتي/حسابي بتاعة العميل):
 * خلفية GlowBg + قايمة بتتسحب تحت هيدر زجاجي عايم وتحت شريط التابات.
 * header = اللي جوه الهيدر · overlay = الشيتات (بتترسم فوق كل حاجة).
 */
export function ProScreen({
  header,
  children,
  refreshControl,
  overlay,
}: {
  header: ReactNode;
  children: ReactNode;
  refreshControl?: ReactElement;
  overlay?: ReactNode;
}) {
  const { c, st } = useStyles();
  const insets = useSafeAreaInsets();
  const [headH, setHeadH] = useState(200);
  // علامة التحميل بتاعة السحب لتحت تنزل تحت الهيدر بدل ما تستخبى وراه
  const rc = refreshControl && isValidElement(refreshControl) ? cloneElement(refreshControl as ReactElement<{ progressViewOffset?: number }>, { progressViewOffset: headH }) : undefined;

  return (
    <View style={st.page}>
      <GlowBg />
      <ScrollView
        style={st.fill}
        contentContainerStyle={[st.listContent, { paddingTop: headH + 14, paddingBottom: Math.max(insets.bottom, 12) + 100 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={rc as ComponentProps<typeof ScrollView>['refreshControl']}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <View style={st.body}>{children}</View>
      </ScrollView>

      {/* الهيدر بعد القايمة: العنصر الـ absolute اللي بعده بيترسم فوق */}
      <View onLayout={(e) => setHeadH(e.nativeEvent.layout.height)} style={[st.header, WEB_FROST, { paddingTop: insets.top + 12 }]}>
        {Platform.OS === 'ios' ? <BlurView intensity={40} tint="default" style={st.fill} /> : null}
        <LinearGradient colors={c.gradient} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={[st.fill, { opacity: Platform.OS === 'android' ? 0.95 : 0.74 }]} />
        <View style={st.glow} />
        <View style={st.glow2} />
        <LinearGradient colors={['rgba(255,255,255,0.22)', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={st.sheen} />
        <View style={st.headInner}>{header}</View>
      </View>
      {overlay}
    </View>
  );
}

/** عنوان الهيدر: سطر صغير + عنوان كبير، وحاجة على الطرف (جرس/عدد) */
export function HeaderTitle({ small, title, sub, right, lead }: { small?: string; title: string; sub?: string; right?: ReactNode; lead?: ReactNode }) {
  const { st } = useStyles();
  return (
    <View style={st.headRow}>
      {lead}
      <View style={st.titleCol}>
        {small ? <Text style={st.hSmall} numberOfLines={1}>{small}</Text> : null}
        <Text style={small ? st.hName : st.hTitle} numberOfLines={1} accessibilityRole="header">{title}</Text>
        {sub ? <Text style={st.hSub} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
}

/** حلقة بيضاء حوالين الصورة/اللوجو (نفس أفاتار العميل) */
export function HeaderRing({ children }: { children: ReactNode }) {
  const { st } = useStyles();
  return <View style={st.ring}>{children}</View>;
}

/** كبسولة زجاج بيضاء جوه الهيدر (فلتر / اختيار) — المختارة بيضاء مليانة */
export function HeaderPill({
  label,
  icon,
  on,
  onPress,
  disabled,
  dot,
  grow,
  role = 'tab',
}: {
  label: string;
  icon?: IconName;
  on?: boolean;
  onPress: () => void;
  disabled?: boolean;
  dot?: string;
  grow?: boolean;
  role?: 'tab' | 'radio' | 'button';
}) {
  const { c, st } = useStyles();
  const [hover, setHover] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      accessibilityRole={role}
      accessibilityState={{ selected: !!on, disabled: !!disabled }}
      style={({ pressed }) => [st.pill, WEB_PRESS, grow && st.grow, hover && !on && st.pillHover, on && st.pillOn, pressed && { transform: [{ scale: 0.97 }] }]}
    >
      {dot ? <View style={[st.dot, { backgroundColor: dot }]} /> : null}
      {icon ? <Ionicons name={icon} size={15} color={on ? c.accent : '#FFFFFF'} /> : null}
      <Text style={[st.pillText, on && { fontFamily: fonts.bold, color: c.accent }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

/** صندوق رقم أبيض زجاج جوه الهيدر */
export function HeaderStat({ num, label, onPress, style }: { num: string; label: string; onPress?: () => void; style?: StyleProp<ViewStyle> }) {
  const { st } = useStyles();
  const [hover, setHover] = useState(false);
  const inner = (
    <>
      <Text style={st.statNum} numberOfLines={1} adjustsFontSizeToFit>{num}</Text>
      <Text style={st.statLabel} numberOfLines={1}>{label}</Text>
    </>
  );
  if (!onPress) return <View style={[st.stat, style]}>{inner}</View>;
  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${num}`}
      style={({ pressed }) => [st.stat, WEB_PRESS, hover && st.pillHover, pressed && { transform: [{ scale: 0.97 }] }, style]}
    >
      {inner}
    </Pressable>
  );
}

/** سطر جوه الهيدر */
export function HeaderRow({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { st } = useStyles();
  return <View style={[st.row, style]}>{children}</View>;
}

/** عدد صغير على طرف الهيدر */
export function HeaderCount({ n }: { n: number }) {
  const { st } = useStyles();
  return (
    <View style={st.count}>
      <Text style={st.countText}>{n}</Text>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    page: { flex: 1 },
    fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
    listContent: { paddingHorizontal: 16 },
    body: { width: '100%', maxWidth: 720, alignSelf: 'center' },

    header: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 20, paddingBottom: 16, zIndex: 1, overflow: 'hidden', borderWidth: 1, borderTopWidth: 0, borderColor: 'rgba(255,255,255,0.28)', borderBottomLeftRadius: 30, borderBottomRightRadius: 30 },
    sheen: { position: 'absolute', top: 0, left: 0, right: 0, height: '65%', pointerEvents: 'none' },
    glow: { position: 'absolute', width: 260, height: 260, borderRadius: 130, top: -120, left: -80, backgroundColor: 'rgba(255,255,255,0.10)', pointerEvents: 'none' },
    glow2: { position: 'absolute', width: 180, height: 180, borderRadius: 90, bottom: -90, right: -50, backgroundColor: 'rgba(255,255,255,0.07)', pointerEvents: 'none' },
    headInner: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 14 },
    headRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    titleCol: { flex: 1, alignItems: 'flex-start' },
    hSmall: { fontFamily: fonts.regular, fontSize: 12.5, color: 'rgba(255,255,255,0.8)' },
    hName: { fontFamily: fonts.bold, fontSize: 20, color: '#FFFFFF', marginTop: 1 },
    hTitle: { fontFamily: fonts.bold, fontSize: 24, color: '#FFFFFF' },
    hSub: { fontFamily: fonts.regular, fontSize: 13, color: 'rgba(255,255,255,0.85)', marginTop: 2 },
    ring: { padding: 2, borderRadius: 22, borderWidth: 2, borderColor: 'rgba(255,255,255,0.6)', backgroundColor: 'rgba(255,255,255,0.15)' },
    row: { flexDirection: 'row', gap: 8 },
    grow: { flex: 1 },

    pill: { flexDirection: 'row', gap: 6, height: 38, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' },
    pillHover: { backgroundColor: 'rgba(255,255,255,0.24)', borderColor: 'rgba(255,255,255,0.5)' },
    pillOn: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
    pillText: { fontFamily: fonts.semibold, fontSize: 13, color: '#FFFFFF' },
    dot: { width: 7, height: 7, borderRadius: 4 },

    stat: { flex: 1, alignItems: 'center', paddingVertical: 8, paddingHorizontal: 6, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' },
    statNum: { fontFamily: fonts.bold, fontSize: 18, color: '#FFFFFF' },
    statLabel: { fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.85)' },

    count: { paddingHorizontal: 11, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.18)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' },
    countText: { fontFamily: fonts.bold, fontSize: 13, color: '#FFFFFF' },
  });
