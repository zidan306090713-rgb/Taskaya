import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { ComponentProps, ReactNode, useCallback, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { AvatarViewer } from '@/components/AvatarViewer';
import { Avatar, EditProfileSheet } from '@/components/EditProfileSheet';
import { LanguageSheet } from '@/components/LanguageSheet';
import { WEB_GLASS, WEB_PRESS } from '@/components/pro/glass';
import { ProGlass } from '@/components/pro/ProGlass';
import { HeaderRow, HeaderStat, HeaderTitle, ProScreen } from '@/components/pro/ProScreen';
import { money, NEW_STATUSES } from '@/components/pro/ProUI';
import { useThemeReveal } from '@/components/ThemeReveal';
import { AccentPickerRow } from '@/components/ui/AccentPicker';
import { lang, layoutRTL, t, tr } from '@/i18n';
import { toLocalDisplay } from '@/lib/phone';
import { useMyProfile } from '@/lib/profile';
import { getMyLedger, getProBookings } from '@/lib/provider';
import { unregisterPush } from '@/lib/push';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts, Palette } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

function useStyles() {
  const { c } = useTheme();
  const styles = useMemo(() => makeStyles(c), [c]);
  return { c, styles };
}

function Row({ icon, tint, label, value, onPress, right, last }: { icon: IconName; tint: [string, string]; label: string; value?: string; onPress?: () => void; right?: ReactNode; last?: boolean }) {
  const { c, styles } = useStyles();
  const inner = (
    <>
      <View style={[styles.ic, { backgroundColor: tint[0] }]}>
        <Ionicons name={icon} size={18} color={tint[1]} />
      </View>
      <Text style={styles.rowLabel}>{label}</Text>
      {value ? <Text style={styles.rowValue}>{value}</Text> : null}
      {right ?? (onPress ? <Ionicons name={layoutRTL() ? 'chevron-back' : 'chevron-forward'} size={18} color={c.iconMuted} /> : null)}
    </>
  );
  return onPress ? (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, WEB_PRESS, !last && styles.rowSep, pressed && { opacity: 0.75 }]} accessibilityRole="button">
      {inner}
    </Pressable>
  ) : (
    <View style={[styles.row, !last && styles.rowSep]}>{inner}</View>
  );
}

/** حساب مقدم الخدمة: نفس شكل حساب العميل، بأرقامه هو ومن غير "عناويني" */
export default function ProAccount() {
  const { c, setMode } = useTheme();
  const styles = useMemo(() => makeStyles(c), [c]);
  const { session } = useAuth();
  const uid = session?.user.id ?? '';
  const me = useMyProfile();
  const [langOpen, setLangOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [stats, setStats] = useState<{ fresh: number; confirmed: number } | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  // الزرار يتحرك فورًا، والوضع الجديد يظهر بدايرة من مكان الضغطة
  const [dark, setDark] = useState(c.isDark);
  const { reveal, prepare } = useThemeReveal();
  const touch = useRef({ x: 0, y: 0 });

  // الأرقام من نفس البيانات المحفوظة (من غير طلبات زيادة)
  useFocusEffect(
    useCallback(() => {
      if (!uid) return;
      getProBookings(uid).then(
        (l) => setStats({ fresh: l.filter((b) => NEW_STATUSES.includes(b.status)).length, confirmed: l.filter((b) => b.status === 'confirmed').length }),
        () => {},
      );
      getMyLedger(uid).then((rows) => setBalance(rows.reduce((a, r) => a + r.amount, 0)));
    }, [uid]),
  );

  const owes = balance != null && balance > 0.004;
  const credit = balance != null && balance < -0.004;
  const name = me?.full_name || session?.user.user_metadata?.full_name || '';
  const rawPhone = me?.phone || session?.user.phone || '';
  const phone = rawPhone ? toLocalDisplay(rawPhone) : '';
  const secondary = phone || session?.user.email || '';

  const header = (
    <>
      <View style={styles.headRow}>
        <Pressable
          onPress={() => me && setViewing(true)}
          disabled={!me}
          accessibilityRole="button"
          accessibilityLabel={tr('عرض الصورة', 'View photo')}
          style={({ pressed }) => [styles.avatarRing, WEB_PRESS, pressed && { opacity: 0.85 }]}
        >
          <Avatar uri={me?.avatar_url} size={60} />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'flex-start' }}>
          <Text style={styles.hSmall}>{tr('حسابي', 'Profile')}</Text>
          {name ? <Text style={styles.hName} numberOfLines={1}>{name}</Text> : null}
          {secondary ? (
            <View style={styles.phoneRow}>
              <Ionicons name={phone ? 'call-outline' : 'mail-outline'} size={13} color="rgba(255,255,255,0.9)" />
              <Text style={styles.phone} numberOfLines={1}>{secondary}</Text>
            </View>
          ) : null}
        </View>
        <Pressable
          onPress={() => me && setEditing(true)}
          disabled={!me}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={tr('تعديل البيانات', 'Edit profile')}
          style={({ pressed }) => [styles.editBtn, WEB_PRESS, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="create-outline" size={16} color="#FFFFFF" />
          <Text style={styles.editText}>{tr('تعديل', 'Edit')}</Text>
        </Pressable>
      </View>
      <HeaderRow>
        <HeaderStat num={stats ? String(stats.fresh) : '…'} label={tr('طلبات جديدة', 'New')} />
        <HeaderStat num={stats ? String(stats.confirmed) : '…'} label={tr('مؤكدة', 'Confirmed')} />
        <HeaderStat
          num={balance != null ? money(Math.abs(balance)) : '…'}
          label={owes ? tr('عليك', 'You owe') : credit ? tr('ليك', 'Your credit') : tr('الرصيد', 'Balance')}
        />
      </HeaderRow>
    </>
  );

  return (
    <ProScreen
      header={header}
      overlay={
        <>
          {langOpen ? <LanguageSheet onClose={() => setLangOpen(false)} /> : null}
          {editing && me ? <EditProfileSheet me={me} onClose={() => setEditing(false)} /> : null}
          {viewing && me ? <AvatarViewer me={me} onClose={() => setViewing(false)} /> : null}
        </>
      }
    >
      {/* كل الخانات في قائمة واحدة */}
      <ProGlass style={styles.list}>
        <Row icon="language-outline" tint={['rgba(15,118,110,0.12)', '#0F766E']} label={tr('اللغة', 'Language')} value={lang === 'ar' ? 'العربية' : 'English'} onPress={() => setLangOpen(true)} />
        <View
          onTouchStart={(e) => {
            touch.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
            prepare();
          }}
        >
          <Row
            icon={dark ? 'moon' : 'sunny'}
            tint={['rgba(124,58,237,0.12)', '#7C3AED']}
            label={tr('الوضع الغامق', 'Dark mode')}
            last
            right={
              <View style={{ direction: 'ltr' }}>
                <Switch
                  value={dark}
                  onValueChange={(v) => {
                    setDark(v);
                    reveal(touch.current.x, touch.current.y, () => setMode(v ? 'dark' : 'light'));
                  }}
                  trackColor={{ false: c.switchOff, true: c.accent }}
                  thumbColor="#FFFFFF"
                  {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as object) : {})}
                  accessibilityLabel={tr('الوضع الغامق', 'Dark mode')}
                />
              </View>
            }
          />
        </View>
        <View style={styles.accentRow}>
          <AccentPickerRow />
        </View>
        <Row icon="headset-outline" tint={['rgba(219,39,119,0.12)', '#DB2777']} label={tr('الدعم الفني', 'Support')} value={tr('قريبًا', 'Soon')} last />
      </ProGlass>

      {/* الخروج */}
      <Pressable
        onPress={async () => {
          await unregisterPush();
          await supabase.auth.signOut();
        }}
        accessibilityRole="button"
        accessibilityLabel={t('logout')}
        style={({ pressed }) => [styles.logout, WEB_GLASS, WEB_PRESS, pressed && { opacity: 0.85 }]}
      >
        <Ionicons name="log-out-outline" size={19} color={c.dangerText} />
        <Text style={styles.logoutText}>{t('logout')}</Text>
      </Pressable>

      <View style={styles.secure}>
        <Ionicons name="shield-checkmark-outline" size={14} color={c.textSecondary} />
        <Text style={styles.secureText}>{tr('بياناتك محمية ومشفّرة', 'Your data is protected & encrypted')}</Text>
      </View>
    </ProScreen>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    headRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    avatarRing: { padding: 2, borderRadius: 22, borderWidth: 2, borderColor: 'rgba(255,255,255,0.6)', backgroundColor: 'rgba(255,255,255,0.15)' },
    hSmall: { fontFamily: fonts.regular, fontSize: 12.5, color: 'rgba(255,255,255,0.8)' },
    hName: { fontFamily: fonts.bold, fontSize: 20, color: '#FFFFFF', marginTop: 1 },
    phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
    phone: { fontFamily: fonts.semibold, fontSize: 13, color: 'rgba(255,255,255,0.9)', letterSpacing: 0.8 },
    editBtn: { flexDirection: 'row', gap: 5, height: 34, paddingHorizontal: 12, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' },
    editText: { fontFamily: fonts.semibold, fontSize: 13, color: '#FFFFFF' },

    list: { marginTop: 0, overflow: 'hidden' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 14 },
    rowSep: { borderBottomWidth: 1, borderBottomColor: c.accentLine },
    ic: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    rowLabel: { flex: 1, fontFamily: fonts.semibold, fontSize: 15, color: c.ink },
    rowValue: { fontFamily: fonts.regular, fontSize: 13, color: c.textSecondary },
    accentRow: { paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: c.accentLine, borderBottomWidth: 1, borderBottomColor: c.accentLine },
    logout: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      height: 50,
      marginTop: 18,
      borderRadius: 16,
      overflow: 'hidden',
      borderWidth: 1,
      backgroundColor: c.isDark ? 'rgba(30,36,52,0.55)' : Platform.OS === 'android' ? 'rgba(255,255,255,0.86)' : 'rgba(255,255,255,0.5)',
      borderColor: c.dangerBorder,
    },
    logoutText: { fontFamily: fonts.bold, fontSize: 15, color: c.dangerText },
    secure: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 16, opacity: 0.85 },
    secureText: { fontFamily: fonts.regular, fontSize: 12, color: c.textSecondary },
  });
