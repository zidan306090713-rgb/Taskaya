import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View , Animated as A2 } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlowBg } from '@/components/home/GlowBg';
import { Chips } from '@/components/ui/Chips';
import { PremiumInput } from '@/components/ui/PremiumInput';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { StickyBar } from '@/components/ui/StickyBar';
import { BookingSuccess } from '@/components/BookingSuccess';
import { CouponField, couponErrText } from '@/components/coupons/CouponField';
import { isRTL, lang, tr } from '@/i18n';
import { getMyCoords } from '@/lib/location';
import {
  Address, Area, forgetProvider, getAreas, getMyAddresses, getProviderService, invalidateAddresses, invalidateBookings,
  isOpen, peekAddresses, peekAreas, peekProviderService, ServiceOption,
} from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts, Palette } from '@/theme';

const SLOTS = [9, 11, 13, 15, 17, 19];
const locale = () => (lang === 'ar' ? 'ar-EG' : 'en-US');
const WEB = Platform.OS === 'web';
const HEAD_FROST = WEB ? ({ backdropFilter: 'blur(18px) saturate(170%)', WebkitBackdropFilter: 'blur(18px) saturate(170%)' } as any) : null;
const CARD_FROST = WEB
  ? ({ backdropFilter: 'blur(14px) saturate(160%)', WebkitBackdropFilter: 'blur(14px) saturate(160%)', outlineStyle: 'none', transition: 'border-color .2s ease, box-shadow .2s ease, background-color .2s ease' } as any)
  : null;

// Latin digits for days/times (same as the price); Arabic-Indic digits rendered broken with the font
const dayNum = (d: Date) => String(d.getDate());
const hourLabel = (h: number) => `${h % 12 || 12}:00 ${h < 12 ? tr('ص', 'AM') : tr('م', 'PM')}`;

type Styles = ReturnType<typeof makeStyles>;

/** Floating glass header (same layers as the home header) */
function Head({ c, styles, title, onBack, onLayout, children }: {
  c: Palette; styles: Styles; title: string; onBack: () => void; onLayout: (e: LayoutChangeEvent) => void; children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View onLayout={onLayout} style={[styles.head, { paddingTop: insets.top + 10 }, HEAD_FROST]}>
      {Platform.OS === 'ios' ? <BlurView intensity={40} tint="default" style={StyleSheet.absoluteFill} /> : null}
      <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { opacity: Platform.OS === 'android' ? 0.95 : 0.74 }]} />
      <View pointerEvents="none" style={[styles.glow, styles.glowA]} />
      <LinearGradient pointerEvents="none" colors={['rgba(255,255,255,0.22)', 'rgba(255,255,255,0)']} style={styles.sheen} />
      <View style={styles.headInner}>
        <View style={styles.headRow}>
          <Pressable onPress={onBack} hitSlop={8} style={styles.backBtn}>
            <Ionicons name={isRTL ? 'arrow-forward' : 'arrow-back'} size={20} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.headTitle} numberOfLines={1}>{title}</Text>
        </View>
        {children}
      </View>
    </View>
  );
}

/** خانة في شريط الخطوات: بتتملي لما الخطوة تخلص، وكلها بتخضر لما الحجز يبقى جاهز */
function StepBar({ on, done }: { on: boolean; done: boolean }) {
  const [fill] = useState(() => new A2.Value(on ? 1 : 0));
  const [green] = useState(() => new A2.Value(done ? 1 : 0));
  useEffect(() => {
    A2.timing(fill, { toValue: on ? 1 : 0, duration: 280, useNativeDriver: false }).start();
  }, [on, fill]);
  useEffect(() => {
    A2.timing(green, { toValue: done ? 1 : 0, duration: 420, useNativeDriver: false }).start();
  }, [done, green]);
  return (
    <View style={{ flex: 1, height: 4, borderRadius: 4, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.28)' }}>
      <A2.View
        style={{
          height: '100%',
          borderRadius: 4,
          width: fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
          backgroundColor: green.interpolate({ inputRange: [0, 1], outputRange: ['#FFFFFF', '#22C55E'] }),
        }}
      />
    </View>
  );
}

/** Booking page: glass header (summary + steps) + days + times + address + details + "confirm" bar */
// مسافة 24 بين الأقسام (العنوان نفسه بقى جوه الكروت — النص هنا للقراءة بس)
const SEC_GAP = { height: 24 };
function Sec(_: { children: string }) {
  return <View style={SEC_GAP} />;
}

export default function Booking() {
  const { c } = useTheme();
  const styles = useMemo(() => makeStyles(c), [c]);
  const insets = useSafeAreaInsets();
  const { psid } = useLocalSearchParams<{ psid: string }>();
  const router = useRouter();
  const { session } = useAuth();
  const uid = session?.user.id ?? '';

  const [svc, setSvc] = useState<ServiceOption | null>(() => peekProviderService(psid));
  const [addresses, setAddresses] = useState<Address[]>(() => peekAddresses(uid) ?? []);
  const [areas, setAreas] = useState<Area[]>(() => peekAreas() ?? []);
  const [addrId, setAddrId] = useState<string | undefined>(undefined);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [street, setStreet] = useState('');
  const [building, setBuilding] = useState('');
  const [details, setDetails] = useState('');
  const [couponId, setCouponId] = useState<string | null>(null);
  const [dayIdx, setDayIdx] = useState<number | undefined>(undefined);
  const [hour, setHour] = useState<number | undefined>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [headH, setHeadH] = useState(230);
  const key = useRef<string | null>(null);
  const [sent, setSent] = useState(false);
  const [svcFailed, setSvcFailed] = useState(false);
  const [sentNote, setSentNote] = useState('');
  const addrReady = addrId !== undefined && (addrId !== 'new' || (!!areaId && !!street.trim()));
  // تفاصيل السجاد إجباري: المغسلة محتاجة تعرف عدد القطع وأحجامها قبل ما تيجي
  const detailsOk = details.trim().length >= 5;
  const allDone = dayIdx !== undefined && hour !== undefined && addrReady && detailsOk;
  const [pop] = useState(() => new A2.Value(0));
  useEffect(() => {
    if (!allDone) return;
    A2.sequence([
      A2.timing(pop, { toValue: 1, duration: 160, useNativeDriver: false }),
      A2.spring(pop, { toValue: 0, friction: 4, useNativeDriver: false }),
    ]).start();
  }, [allDone, pop]);

  const loadSvc = () => {
    setSvcFailed(false);
    getProviderService(psid)
      .then(setSvc)
      .catch(() => setSvcFailed(true));
  };
  useEffect(() => {
    getProviderService(psid)
      .then(setSvc)
      .catch(() => setSvcFailed(true));
  }, [psid]);
  useEffect(() => {
    getAreas().then(setAreas);
    getMyAddresses(uid).then((a) => {
      setAddresses(a);
      // no auto-pick: the customer chooses the address
    });
  }, [psid, uid]);

  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = new Date();
        d.setDate(d.getDate() + i);
        d.setHours(0, 0, 0, 0);
        return d;
      }),
    [],
  );
  const isPast = (h: number) => dayIdx === 0 && h <= new Date().getHours();
  const weekday = (d: Date, i: number) =>
    i === 0 ? tr('النهارده', 'Today') : i === 1 ? tr('بكرة', 'Tomorrow') : d.toLocaleDateString(locale(), { weekday: 'short' });
  const onBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const onHeadLayout = (e: LayoutChangeEvent) => setHeadH(e.nativeEvent.layout.height);
  const title = tr('اطلب غسيل سجادك', 'Order a carpet wash');

  if (!svc) {
    return (
      <View style={{ flex: 1 }}>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={[styles.inner, { paddingTop: headH + 16 }]}>
          {svcFailed ? (
            <View style={styles.failWrap}>
              <Ionicons name="cloud-offline-outline" size={30} color={c.accentText} />
              <Text style={styles.failText}>{tr('مقدرناش نجيب بيانات المغسلة، اتأكد من النت', "Couldn't load the laundry, check your connection")}</Text>
              <Pressable onPress={loadSvc} style={styles.failBtn} accessibilityRole="button">
                <Text style={styles.failBtnText}>{tr('حاول تاني', 'Try again')}</Text>
              </Pressable>
            </View>
          ) : (
            <PageSkeleton />
          )}
        </View>
        <Head c={c} styles={styles} title={title} onBack={onBack} onLayout={onHeadLayout} />
      </View>
    );
  }

  const svcName = lang === 'ar' ? svc.services.name_ar : svc.services.name_en;
  const priceText =
    svc.pricing_model === 'custom_quote'
      ? tr('حسب العرض', 'Custom quote')
      : `${svc.pricing_model === 'starting_from' ? tr('يبدأ من', 'From') + ' ' : ''}${svc.base_price} ${tr('ج.م', 'EGP')}`;
  const note =
    svc.pricing_model === 'fixed'
      ? tr('سعر ثابت', 'Fixed price')
      : svc.pricing_model === 'starting_from'
      ? tr('السعر النهائي بعد المعاينة', 'Final after inspection')
      : tr('هيوصلك عرض سعر توافق عليه', "You'll approve a quote");
  const addrDone = addrId !== undefined && (addrId !== 'new' || (!!areaId && !!street.trim()));
  const filled = (dayIdx !== undefined ? 1 : 0) + (hour !== undefined ? 1 : 0) + (addrDone ? 1 : 0) + (detailsOk ? 1 : 0);
  const hours = svc.provider_profiles.hours?.trim() || null;

  const open = isOpen(svc.provider_profiles);
  const closedMsg = tr('المغسلة مش متاحة دلوقتي، جرّب مغسلة تانية أو ارجع بعدين', 'This laundry is unavailable right now. Try another laundry or come back later.');

  const submit = async () => {
    setError('');
    if (!open) return setError(closedMsg);
    key.current ??= `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    if (dayIdx === undefined || hour === undefined) return setError(tr('اختار اليوم والوقت', 'Pick a day and time'));
    if (addrId === undefined) return setError(tr('اختار العنوان', 'Pick an address'));
    if (addrId === 'new' && (!areaId || !street.trim())) return setError(tr('أكمل بيانات العنوان', 'Complete the address'));
    if (!detailsOk) return setError(tr('اكتب عندك كام سجادة وأحجامها تقريبًا', 'Tell us how many carpets and their rough sizes'));
    setLoading(true);

    let address_id = addrId;
    if (addrId === 'new') {
      // موقع الجهاز مع العنوان (عشان المسافة تتحسب للعميل وللمغسلة). لو رفض الإذن بنحفظ من غيره
      const at = await getMyCoords(true);
      const { data, error: addrErr } = await supabase
        .from('addresses')
        .insert({
          customer_id: uid, label: tr('عنوان', 'Address'), area_id: areaId, street: street.trim(), building: building.trim() || null,
          ...(at ? { latitude: at.lat, longitude: at.lng } : null),
        })
        .select('id')
        .single();
      if (addrErr || !data) {
        setLoading(false);
        return setError(addrErr?.message ?? 'Error');
      }
      address_id = data.id;
      invalidateAddresses(uid);
      setAddrId(data.id);
      setAddresses((a) => [{ id: data.id, label: null, street: street.trim(), building: building.trim() || null, area_id: areaId ?? null }, ...a]);
    }

    const when = new Date(days[dayIdx]);
    when.setHours(hour, 0, 0, 0);
    const { data: newB, error: bookErr } = await supabase.from('bookings').insert({
      customer_id: uid,
      provider_service_id: psid,
      address_id,
      details: details.trim() || null,
      scheduled_at: when.toISOString(),
      idempotency_key: key.current,
    }).select('id').single();
    if (!bookErr && newB && couponId) {
      const { error: cpErr } = await supabase.rpc('set_booking_coupon', { p_booking: newB.id, p_coupon: couponId });
      // الطلب نفسه اتبعت؛ بس الكوبون ماتطبقش — نقول للعميل بدل ما يفتكر إن الخصم اتحسب
      if (cpErr) setSentNote(`${tr('الطلب اتبعت من غير الكوبون', 'Order sent without the coupon')}: ${couponErrText(cpErr.message)}`);
    }
    setLoading(false);
    if (bookErr?.hint === 'PROVIDER_UNAVAILABLE') {
      forgetProvider(svc.provider_id, psid);
      getProviderService(psid).then(setSvc).catch(() => {});
      return setError(closedMsg);
    }
    if (bookErr && bookErr.code !== '23505') return setError(bookErr.message);
    invalidateBookings();
    setSent(true);
  };


  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ headerShown: false }} />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.inner, { paddingTop: headH, paddingBottom: insets.bottom + 130 }]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        {/* ===== Day ===== */}
        <Sec>{tr('اليوم', 'Day')}</Sec>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.daysScroll} contentContainerStyle={styles.days}>
          {days.map((d, i) => {
            const on = dayIdx === i;
            return (
              <Pressable
                key={i}
                onPress={() => { setDayIdx(i); setHour(undefined); }}
                style={({ hovered }: any) => [styles.card, styles.day, CARD_FROST, hovered && !on && styles.hover, on && styles.cardOn]}
              >
                <Text style={[styles.dayName, on && styles.onText]} numberOfLines={1}>{weekday(d, i)}</Text>
                <Text style={[styles.dayNum, on && styles.onText]}>{dayNum(d)}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* ===== Time ===== */}
        <Sec>{tr('الوقت', 'Time')}</Sec>
        <View style={styles.times}>
          {SLOTS.map((h) => {
            const past = isPast(h);
            const on = hour === h;
            return (
              <Pressable
                key={h}
                disabled={past}
                onPress={() => setHour(h)}
                style={({ hovered }: any) => [styles.card, styles.time, CARD_FROST, past && styles.timePast, hovered && !on && !past && styles.hover, on && styles.cardOn]}
              >
                <Text style={[styles.timeText, on && styles.onText, past && styles.pastText]}>{hourLabel(h)}</Text>
              </Pressable>
            );
          })}
        </View>
        {hours ? (
          <View style={styles.hoursRow}>
            <Ionicons name="time-outline" size={14} color={c.textSecondary} />
            <Text style={styles.hoursText}>{`${tr('مواعيد المغسلة', 'Laundry hours')}: ${hours}`}</Text>
          </View>
        ) : null}

        {/* ===== Address ===== */}
        <Sec>{tr('العنوان', 'Address')}</Sec>
        {addresses.map((a) => {
          const on = addrId === a.id;
          return (
            <Pressable
              key={a.id}
              onPress={() => setAddrId(a.id)}
              style={({ hovered }: any) => [styles.card, styles.addr, CARD_FROST, hovered && !on && styles.hover, on && styles.cardOn]}
            >
              <View style={[styles.addrIcon, on && styles.addrIconOn]}>
                <Ionicons name="home-outline" size={17} color={on ? '#FFFFFF' : c.accentText} />
              </View>
              <Text style={styles.addrText} numberOfLines={1}>{[a.street, a.building].filter(Boolean).join(' · ') || a.label || '-'}</Text>
              <View style={[styles.radio, on && styles.radioOn]} />
            </Pressable>
          );
        })}
        <Pressable onPress={() => setAddrId('new')} style={[styles.newAddr, addrId === 'new' && styles.newAddrOn]}>
          <Ionicons name="add" size={18} color={c.accentText} />
          <Text style={styles.newText}>{tr('عنوان جديد', 'New address')}</Text>
        </Pressable>
        {addrId === 'new' ? (
          <View style={styles.newForm}>
            <Text style={styles.label}>{tr('المنطقة', 'Area')}</Text>
            <Chips items={areas.map((a) => ({ key: a.id, label: lang === 'ar' ? a.name_ar : a.name_en }))} value={areaId} onChange={setAreaId} />
            <View style={{ height: 10 }} />
            <PremiumInput icon="trail-sign-outline" label={tr('الشارع', 'Street')} value={street} onChangeText={setStreet} />
            <PremiumInput icon="business-outline" label={tr('العمارة / الشقة', 'Building / Apartment')} value={building} onChangeText={setBuilding} />
          </View>
        ) : null}

        {/* ===== Details ===== */}
        <Sec>{tr('تفاصيل الطلب', 'Request details')}</Sec>
        <TextInput
          value={details}
          onChangeText={setDetails}
          multiline
          placeholder={tr('عندك كام سجادة وأحجامها تقريبًا؟', 'How many carpets, and their rough sizes?')}
          placeholderTextColor={c.placeholder}
          selectionColor={c.accent}
          style={[styles.card, styles.textarea, CARD_FROST, { textAlign: isRTL ? 'right' : 'left' }, WEB ? ({ direction: isRTL ? 'rtl' : 'ltr' } as any) : null]}
        />

        <View style={{ height: 24 }} />
        <View style={[styles.card, CARD_FROST, { padding: 14, borderRadius: 24 }]}>
          <CouponField value={couponId} price={null} onApplied={(id) => setCouponId(id)} />
        </View>

        {error ? (
          <View style={styles.error}>
            <Ionicons name="alert-circle" size={18} color={c.dangerText} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
      </ScrollView>

      <Head c={c} styles={styles} title={title} onBack={onBack} onLayout={onHeadLayout}>
        {/* Service summary = white glass box inside the header */}
        <View style={styles.sumBox}>
          <View style={styles.sumRing}>
            <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.sumIcon}>
              <Ionicons name="water" size={20} color="#FFFFFF" />
            </LinearGradient>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.sumName} numberOfLines={1}>{svcName}</Text>
            <Text style={styles.sumSub} numberOfLines={1}>{svc.provider_profiles.business_name}</Text>
          </View>
          <View style={{ alignItems: isRTL ? 'flex-start' : 'flex-end' }}>
            <Text style={styles.sumPrice}>{priceText}</Text>
            <Text style={styles.sumNote}>{note}</Text>
          </View>
        </View>
        <View style={styles.stepsRow}>
          <Text style={styles.stepTxt}>{allDone ? tr('جاهز للتأكيد ✓', 'Ready to confirm ✓') : tr(`خطوة ${filled + 1} من 4`, `Step ${filled + 1} of 4`)}</Text>
          <A2.View style={[styles.steps, { transform: [{ scaleY: pop.interpolate({ inputRange: [0, 1], outputRange: [1, 2.2] }) }] }]}>
            {[1, 2, 3, 4].map((i) => (
              <StepBar key={i} on={i <= filled} done={allDone} />
            ))}
          </A2.View>
        </View>
      </Head>

      <StickyBar
        label={dayIdx !== undefined && hour !== undefined ? `${weekday(days[dayIdx], dayIdx)} ${dayNum(days[dayIdx])} · ${hourLabel(hour)}` : tr('اختار اليوم والوقت', 'Pick a day and time')}
        value={priceText}
        title={open ? tr('تأكيد الحجز', 'Confirm booking') : tr('مش متاح حاليًا', 'Unavailable')}
        onPress={() => void submit()}
        busy={loading}
        disabled={!open || !allDone}
      />
      {sent ? <BookingSuccess note={sentNote || undefined} onDone={() => router.dismissTo('/orders')} /> : null}
    </View>
  );
}

const makeStyles = (c: Palette) => {
  const android = Platform.OS === 'android';
  const extra = {
    failWrap: { alignItems: 'center' as const, gap: 12, marginTop: 30 },
    failText: { fontFamily: fonts.regular, fontSize: 14, color: c.textSecondary, textAlign: 'center' as const },
    failBtn: { paddingHorizontal: 22, paddingVertical: 10, borderRadius: 999, backgroundColor: c.accent },
    failBtnText: { fontFamily: fonts.semibold, fontSize: 14, color: '#FFFFFF' },
    hoursRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, marginTop: 10, paddingHorizontal: 4 },
    hoursText: { flex: 1, fontFamily: fonts.semibold, fontSize: 12.5, color: c.textSecondary },
  };
  const glassBg = c.isDark ? (android ? c.card : 'rgba(255,255,255,0.06)') : android ? 'rgba(255,255,255,0.86)' : 'rgba(255,255,255,0.72)';
  return StyleSheet.create({
    ...extra,
    inner: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 16 },

    // header
    head: { position: 'absolute', top: 0, left: 0, right: 0, paddingBottom: 14, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden', zIndex: 2 },
    glow: { position: 'absolute', borderRadius: 999 },
    glowA: { width: 190, height: 190, top: -70, right: -40, backgroundColor: 'rgba(255,255,255,0.16)' },
    glowB: { width: 150, height: 150, bottom: -80, left: -30, backgroundColor: 'rgba(255,255,255,0.10)' },
    sheen: { position: 'absolute', top: 0, left: 0, right: 0, height: '55%' },
    headInner: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 16 },
    headRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    backBtn: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.32)' },
    headTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 20, color: '#FFFFFF' },
    sumBox: { marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.26)' },
    sumRing: { padding: 2, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.9)' },
    sumIcon: { width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    sumName: { fontFamily: fonts.bold, fontSize: 16, color: '#FFFFFF' },
    sumSub: { fontFamily: fonts.regular, fontSize: 12.5, color: 'rgba(255,255,255,0.78)' },
    sumPrice: { fontFamily: fonts.bold, fontSize: 15, color: '#FFFFFF' },
    sumNote: { fontFamily: fonts.regular, fontSize: 11, color: 'rgba(255,255,255,0.75)' },
    stepsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
    stepTxt: { fontFamily: fonts.semibold, fontSize: 12, color: 'rgba(255,255,255,0.85)' },
    steps: { flex: 1, flexDirection: 'row', gap: 6 },
    step: { flex: 1, height: 4, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.28)' },
    stepOn: { backgroundColor: '#FFFFFF' },

    // glass cards
    card: { backgroundColor: glassBg, borderWidth: 1, borderColor: c.isDark ? 'rgba(255,255,255,0.10)' : c.accentBorder },
    cardOn: { borderColor: c.accent, backgroundColor: c.accentSoft, shadowColor: c.accent, shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
    hover: { borderColor: c.accent },
    onText: { color: c.accentText, fontFamily: fonts.bold },

    secBar: { width: 5, height: 20, borderRadius: 3 },
    sec: { fontFamily: fonts.bold, fontSize: 16, color: c.text },

    daysScroll: { marginHorizontal: -16, marginVertical: -8 },
    days: { gap: 8, paddingVertical: 12, paddingHorizontal: 16 },
    day: { width: 72, paddingVertical: 11, borderRadius: 18, alignItems: 'center' },
    dayName: { fontFamily: fonts.regular, fontSize: 12, color: c.textSecondary },
    dayNum: { fontFamily: fonts.bold, fontSize: 21, color: c.text, marginTop: 2 },

    times: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    time: { width: '31.5%', flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, paddingVertical: 12, borderRadius: 16 },
    timePast: { backgroundColor: c.isDark ? 'rgba(255,255,255,0.03)' : 'rgba(232,237,246,0.9)', borderColor: 'transparent' },
    timeText: { fontFamily: fonts.semibold, fontSize: 15, color: c.text },
    pastText: { color: c.placeholder },

    addr: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginBottom: 8, borderRadius: 18 },
    addrIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accentSoft },
    addrIconOn: { backgroundColor: c.accent },
    addrText: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: c.text },
    radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: c.iconMuted },
    radioOn: { borderWidth: 5, borderColor: c.accent },
    newAddr: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, padding: 12, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.accentBorder },
    newAddrOn: { borderColor: c.accent, backgroundColor: c.accentSoft },
    newText: { fontFamily: fonts.semibold, fontSize: 14, color: c.accentText },
    newForm: { marginTop: 10 },
    label: { fontFamily: fonts.semibold, fontSize: 13.5, color: c.text },

    textarea: { minHeight: 100, borderRadius: 18, padding: 14, fontFamily: fonts.regular, fontSize: 15, color: c.ink, textAlignVertical: 'top' },
    error: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, padding: 12, borderRadius: 14, backgroundColor: c.dangerBg, borderWidth: 1, borderColor: c.dangerBorder },
    errorText: { flex: 1, fontFamily: fonts.semibold, fontSize: 13, color: c.dangerText },
  });
};
