import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ComponentProps, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { GlowBg } from '@/components/home/GlowBg';
import { CouponField } from '@/components/coupons/CouponField';
import { Skeleton, SkeletonText } from '@/components/ui/Skeleton';
import { isRTL, lang, tr } from '@/i18n';
import { answerQuote, Booking, cancelBooking, getMyBookings, myReviewOf } from '@/lib/api';
import { RateBox } from '@/components/orders/RateBox';
import { usePullRefresh } from '@/components/ui/Refresh';
import { takeRateNudge } from '@/lib/rateNudge';
import { useOnPush } from '@/lib/push';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts, Palette, rgba } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

const SHEET_FROST = Platform.OS === 'web' ? ({ backdropFilter: 'blur(16px) saturate(160%)', WebkitBackdropFilter: 'blur(16px) saturate(160%)' } as any) : null;
const SHEET_DIM = Platform.OS === 'web' ? ({ backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' } as any) : null;

const STATUS: Record<string, { ar: string; en: string; color: string; icon: IconName }> = {
  pending: { ar: 'بانتظار عرض السعر', en: 'Awaiting quote', color: '#D97706', icon: 'time-outline' },
  accepted: { ar: 'بانتظار عرض السعر', en: 'Awaiting quote', color: '#D97706', icon: 'time-outline' },
  quotation_submitted: { ar: 'بانتظار عرض السعر', en: 'Awaiting quote', color: '#D97706', icon: 'time-outline' },
  awaiting_customer_approval: { ar: 'عرض سعر وصلك', en: 'Quote received', color: '#7C3AED', icon: 'pricetag-outline' },
  confirmed: { ar: 'مؤكد', en: 'Confirmed', color: '#2563EB', icon: 'shield-checkmark-outline' },
  picked_up: { ar: 'تم الاستلام', en: 'Picked up', color: '#0891B2', icon: 'cube-outline' },
  in_progress: { ar: 'جاري التنظيف', en: 'Cleaning', color: '#0EA5E9', icon: 'water-outline' },
  ready: { ar: 'جاهز للتسليم', en: 'Ready', color: '#7C3AED', icon: 'checkmark-circle-outline' },
  out_for_delivery: { ar: 'في الطريق إليك', en: 'On the way', color: '#2563EB', icon: 'car-outline' },
  completed: { ar: 'تم التسليم', en: 'Delivered', color: '#16A34A', icon: 'checkmark-done-outline' },
  cancelled: { ar: 'ملغي', en: 'Cancelled', color: '#64748B', icon: 'close-circle-outline' },
  rejected: { ar: 'مرفوض', en: 'Rejected', color: '#DC2626', icon: 'ban-outline' },
};
const PRICING: Record<string, { ar: string; en: string }> = {
  fixed: { ar: 'سعر ثابت', en: 'Fixed price' },
  starting_from: { ar: 'يبدأ من', en: 'Starting from' },
  custom_quote: { ar: 'بعرض سعر', en: 'By quote' },
};
const AWAITING = 'awaiting_customer_approval';
const CURRENT = ['pending', 'accepted', 'quotation_submitted', AWAITING, 'confirmed', 'picked_up', 'in_progress', 'ready', 'out_for_delivery'];
// خطوات شريط التقدّم: اتطلب ← مؤكد ← استلام ← تنظيف ← في الطريق ← اتسلّم
const STEP: Record<string, number> = {
  pending: 0, accepted: 0, quotation_submitted: 0, confirmed: 1, picked_up: 2, in_progress: 3, ready: 3, out_for_delivery: 4,
};
const STEPS = [
  { ar: 'اتطلب', en: 'Requested' },
  { ar: 'مؤكد', en: 'Confirmed' },
  { ar: 'استلام', en: 'Pickup' },
  { ar: 'تنظيف', en: 'Cleaning' },
  { ar: 'توصيل', en: 'Delivery' },
  { ar: 'تم', en: 'Done' },
];
// أسباب جاهزة لرفض عرض السعر (العميل يقدر يكتب غيرها)
const REJECT_REASONS = [
  { ar: 'السعر عالي', en: 'Price is too high' },
  { ar: 'لقيت عرض أحسن', en: 'Found a better offer' },
  { ar: 'غيّرت رأيي', en: 'Changed my mind' },
];
// أسباب جاهزة لإلغاء الطلب + الحالات اللي العميل يقدر يلغي فيها (قبل استلام السجاد)
const CANCEL_REASONS = [
  { ar: 'غيّرت رأيي', en: 'Changed my mind' },
  { ar: 'الميعاد مش مناسب', en: 'Timing does not suit me' },
  { ar: 'طلبت بالغلط', en: 'Ordered by mistake' },
];
const PRE_PICKUP = ['pending', 'accepted', 'quotation_submitted', 'confirmed'];

const locale = () => (lang === 'ar' ? 'ar-EG' : 'en-US');
const EGP = () => tr('ج.م', 'EGP');
const L = (x: { ar: string; en: string }) => (lang === 'ar' ? x.ar : x.en);
const statusOf = (s: string) => STATUS[s] ?? { ar: s, en: s, color: '#64748B', icon: 'ellipse-outline' as IconName };
const whenOf = (b: Booking) =>
  b.scheduled_at
    ? new Date(b.scheduled_at).toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
    : null;
const titleOf = (b: Booking) => (b.services ? (lang === 'ar' ? b.services.name_ar : b.services.name_en) : '-');
const providerOf = (b: Booking) => b.provider_profiles?.business_name ?? tr('مغسلة', 'Laundry');

const WEB_GLASS =
  Platform.OS === 'web'
    ? ({ backdropFilter: 'blur(14px) saturate(160%)', WebkitBackdropFilter: 'blur(14px) saturate(160%)', transition: 'border-color .2s ease, box-shadow .2s ease' } as any)
    : null;
const WEB_FROST = Platform.OS === 'web' ? ({ backdropFilter: 'blur(18px) saturate(170%)', WebkitBackdropFilter: 'blur(18px) saturate(170%)' } as any) : null;

function useStyles() {
  const { c } = useTheme();
  return { c, styles: useMemo(() => makeStyles(c), [c]) };
}

function Badge({ status }: { status: string }) {
  const { styles } = useStyles();
  const st = statusOf(status);
  return (
    <View style={[styles.badge, { backgroundColor: st.color + '1A' }]}>
      <Ionicons name={st.icon} size={12} color={st.color} />
      <Text style={[styles.badgeText, { color: st.color }]} numberOfLines={1}>{L(st)}</Text>
    </View>
  );
}

function Thumb({ b, size = 46 }: { b: Booking; size?: number }) {
  const { c, styles } = useStyles();
  const uri = b.provider_profiles?.logo_url ?? b.provider_profiles?.cover_url ?? null;
  return (
    <View style={[styles.thumb, { width: size, height: size, borderRadius: size * 0.3 }]}>
      {uri ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : (
        <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, styles.center]}>
          <Ionicons name="water" size={size * 0.45} color="#FFFFFF" />
        </LinearGradient>
      )}
    </View>
  );
}

// شريط التقدّم: 4 نقط
function Tracker({ step }: { step: number }) {
  const { styles } = useStyles();
  return (
    <View style={{ marginTop: 12 }}>
      <View style={styles.trk}>
        {STEPS.map((_, i) => (
          <View key={i} style={[styles.trkItem, i === STEPS.length - 1 && { flex: 0 }]}>
            <View style={[styles.dot, i <= step && styles.dotOn]} />
            {i < STEPS.length - 1 ? <View style={[styles.line, i < step && styles.lineOn]} /> : null}
          </View>
        ))}
      </View>
      <View style={styles.trkLabels}>
        {STEPS.map((s, i) => (
          <Text key={i} style={[styles.trkLabel, i <= step && styles.trkLabelOn]}>{L(s)}</Text>
        ))}
      </View>
    </View>
  );
}

// ===== كارت الطلب =====
function OrderCard({ b, onOpen }: { b: Booking; onOpen: () => void }) {
  const { c, styles } = useStyles();
  const awaiting = b.status === AWAITING;
  const price = b.final_price ?? b.quoted_price;
  const when = whenOf(b);
  const step = STEP[b.status];
  const [hover, setHover] = useState(false);
  const sheen = c.isDark ? (['rgba(255,255,255,0.08)', 'rgba(255,255,255,0)'] as const) : (['rgba(255,255,255,0.7)', 'rgba(255,255,255,0)'] as const);

  return (
    <Pressable
      onPress={onOpen}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.card, WEB_GLASS, hover && styles.cardHover, awaiting && styles.cardHot, pressed && { opacity: 0.9 }]}
    >
      {Platform.OS === 'ios' ? <BlurView intensity={28} tint={c.isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} /> : null}
      <LinearGradient colors={sheen} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.cardSheen} />
      <View style={styles.topRow}>
        <Thumb b={b} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>{titleOf(b)}</Text>
          <Text style={styles.sub} numberOfLines={1}>{providerOf(b)}</Text>
        </View>
        <Badge status={b.status} />
      </View>

      {awaiting ? (
        <View style={styles.quote}>
          <Text style={styles.quoteText}>{tr('عرض سعر جديد', 'New price quote')}</Text>
          <Text style={styles.quoteVal}>
            {b.quoted_price} {EGP()} {isRTL ? '←' : '→'}
          </Text>
        </View>
      ) : null}

      {when && !awaiting ? (
        <View style={styles.when}>
          <Ionicons name="calendar-outline" size={14} color={c.iconMuted} />
          <Text style={styles.whenText}>{when}</Text>
        </View>
      ) : null}

      {step !== undefined ? <Tracker step={step} /> : null}

      <View style={styles.foot}>
        <View style={styles.numPill}>
          <Text style={styles.numText}>#{b.booking_number}</Text>
        </View>
        {b.status === 'completed' && !myReviewOf(b) ? (
          <View style={styles.ratePill}>
            <Ionicons name="star" size={12} color="#F59E0B" />
            <Text style={styles.rateText}>{tr('قيّم المغسلة', 'Rate the laundry')}</Text>
          </View>
        ) : null}
        <Text style={[styles.price, price == null && styles.priceMuted]}>{price != null ? `${price} ${EGP()}` : tr('السعر لم يحدد بعد', 'Price not set yet')}</Text>
      </View>
    </Pressable>
  );
}

function Row({ icon, label, children }: { icon: IconName; label: string; children: ReactNode }) {
  const { c, styles } = useStyles();
  return (
    <View style={styles.dRow}>
      <View style={styles.dIcon}>
        <Ionicons name={icon} size={17} color={c.accentText} />
      </View>
      <Text style={styles.dLabel}>{label}</Text>
      <Text style={styles.dValue} numberOfLines={2}>{children}</Text>
    </View>
  );
}

// ===== نافذة التفاصيل + الموافقة / الرفض =====
function OrderSheet({ b, onClose, onChanged }: { b: Booking; onClose: () => void; onChanged: () => void }) {
  const { c, styles } = useStyles();
  const [confirmNo, setConfirmNo] = useState(false);
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [err, setErr] = useState('');
  const awaiting = b.status === AWAITING;
  const [reason, setReason] = useState('');
  // لو العرض جه بعد ما الطلب اتأكد (مثلًا بعد القياس عند الاستلام): الرفض بيرجّع السعر القديم
  const keeps = ['confirmed', 'picked_up', 'in_progress'].includes(b.quote_prev_status ?? '');
  const [coupon, setCoupon] = useState<string | null>(b.coupon_id ?? null);
  const [disc, setDisc] = useState(Number(b.discount_amount ?? 0));
  const beforeQuote = ['pending', 'accepted', 'quotation_submitted'].includes(b.status);
  const canCancel = PRE_PICKUP.includes(b.status) || (b.status === AWAITING && PRE_PICKUP.includes(b.quote_prev_status ?? 'pending'));
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cReason, setCReason] = useState('');
  const [cBusy, setCBusy] = useState(false);
  const [cErr, setCErr] = useState('');
  const doCancel = async () => {
    setCErr('');
    if (!cReason.trim()) {
      setCErr(tr('اختار أو اكتب سبب الإلغاء', 'Pick or write a reason'));
      return;
    }
    setCBusy(true);
    const { error } = await cancelBooking(b.id, cReason);
    setCBusy(false);
    if (error) {
      setCErr(String(error.message).includes('CANCEL_NOT_ALLOWED_NOW')
        ? tr('مينفعش يتلغي بعد ما السجاد اتستلم', 'Can’t cancel after pickup')
        : tr('حصلت مشكلة، حاول تاني', 'Something went wrong, please try again'));
      return;
    }
    setCancelOpen(false);
    onChanged();
  };
  const price = b.final_price ?? b.quoted_price;
  const when = whenOf(b);


  const [anim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(anim, { toValue: 1, duration: 100, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [anim]);
  // زجاج: شفاف على الويب و iOS، شبه مصمت على أندرويد (من غير elevation)
  const sheetBg = c.isDark
    ? Platform.OS === 'android' ? 'rgba(21,26,36,0.97)' : 'rgba(21,26,36,0.78)'
    : Platform.OS === 'android' ? 'rgba(255,255,255,0.97)' : 'rgba(255,255,255,0.78)';
  const answer = async (accept: boolean) => {
    setErr('');
    if (!accept && !reason.trim()) {
      setErr(tr('اختار أو اكتب سبب الرفض', 'Pick or write a reason'));
      return;
    }
    setBusy(accept ? 'yes' : 'no');
    const { error } = await answerQuote(b.id, accept, reason);
    setBusy(null);
    if (error) {
      setErr(tr('حصلت مشكلة، حاول تاني', 'Something went wrong, please try again'));
      return;
    }
    setConfirmNo(false);
    onChanged();
  };

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={{ flex: 1, direction: isRTL ? 'rtl' : 'ltr' }}>
        <Pressable style={[StyleSheet.absoluteFill, styles.backdrop, SHEET_DIM]} onPress={onClose} accessibilityLabel={tr('إغلاق', 'Close')} />
        <View style={styles.wrap}>
          <Animated.View style={[styles.sheet, SHEET_FROST, { overflow: 'hidden', backgroundColor: sheetBg, borderColor: c.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.9)', shadowColor: c.accent, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }, { scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }]}>
            {Platform.OS === 'ios' ? <BlurView intensity={40} tint={c.isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} /> : null}
            <View style={SG.band}>
              <LinearGradient colors={c.gradient} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={[StyleSheet.absoluteFill, { opacity: Platform.OS === 'android' ? 0.95 : 0.85 }]} />
              <View style={SG.glow} />
              <View style={SG.glow2} />
              <LinearGradient colors={['rgba(255,255,255,0.22)', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={SG.sheen} />
              <View style={SG.bandRow}>
                <View style={SG.ring}>
                  <Thumb b={b} size={44} />
                </View>
                <Text style={[styles.sheetTitle, { color: '#FFFFFF' }]} numberOfLines={2}>{titleOf(b)}</Text>
                <Pressable onPress={onClose} hitSlop={10} style={SG.close} accessibilityLabel={tr('إغلاق', 'Close')}>
                  <Ionicons name="close" size={20} color="#FFFFFF" />
                </Pressable>
              </View>
            </View>
            <ScrollView contentContainerStyle={styles.sheetBody} bounces={false} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
              <View style={styles.badgeRow}>
                <Badge status={b.status} />
                <View style={styles.numPill}>
                  <Text style={styles.numText}>#{b.booking_number}</Text>
                </View>
              </View>

              {STEP[b.status] !== undefined ? <Tracker step={STEP[b.status]} /> : null}

              <View style={styles.details}>
                <Row icon="business-outline" label={tr('المغسلة', 'Laundry')}>{providerOf(b)}</Row>
                {when ? <Row icon="calendar-outline" label={tr('الميعاد', 'Date')}>{when}</Row> : null}
                <Row icon="pricetag-outline" label={tr('نوع السعر', 'Pricing')}>
                  {b.pricing_model && PRICING[b.pricing_model] ? L(PRICING[b.pricing_model]) : '-'}
                </Row>
                {!awaiting ? (
                  <Row icon="cash-outline" label={tr('السعر', 'Price')}>
                    {price != null ? (disc > 0 ? `${Math.max(price - disc, 0)} ${EGP()} · ${tr(`بعد خصم ${disc}`, `after ${disc} off`)}` : `${price} ${EGP()}`) : tr('لم يحدد بعد', 'Not set yet')}
                  </Row>
                ) : null}
              </View>

              {b.cancel_reason && (b.status === 'cancelled' || b.status === 'rejected') ? (
                <View style={styles.reason}>
                  <Ionicons name="information-circle-outline" size={18} color={c.dangerText} />
                  <Text style={styles.reasonText}>{b.cancel_reason}</Text>
                </View>
              ) : null}

              {b.quote_reject_reason && !awaiting && STEP[b.status] === 0 ? (
                <View style={[styles.reason, styles.reasonInfo]}>
                  <Ionicons name="chatbubble-ellipses-outline" size={18} color={c.textSecondary} />
                  <Text style={[styles.reasonText, { color: c.textSecondary }]}>
                    {tr(`رفضت العرض: «${b.quote_reject_reason}». مستنيين عرض جديد من المغسلة.`, `You declined: “${b.quote_reject_reason}”. Waiting for a new quote.`)}
                  </Text>
                </View>
              ) : null}

              {b.status === 'completed' ? <RateBox bookingId={b.id} review={myReviewOf(b)} onDone={onChanged} /> : null}

              {beforeQuote ? (
                <View style={styles.details}>
                  <CouponField bookingId={b.id} value={coupon} price={null} onApplied={(id, d) => { setCoupon(id); setDisc(d); }} />
                </View>
              ) : null}

              {awaiting ? (
                <View style={styles.quoteBox}>
                  <View style={styles.quoteHead}>
                    <Ionicons name="chatbubble-ellipses-outline" size={18} color="#7C3AED" />
                    <Text style={styles.quoteTitle}>{tr('عرض سعر جديد', 'New price quote')}</Text>
                  </View>
                  <View style={styles.quotePrices}>
                    {b.quote_prev_price != null ? (
                      <>
                        <Text style={styles.oldPrice}>
                          {b.quote_prev_price} {EGP()}
                        </Text>
                        <Ionicons name={isRTL ? 'arrow-back' : 'arrow-forward'} size={16} color={c.iconMuted} />
                      </>
                    ) : null}
                    <Text style={styles.newPrice}>
                      {b.quoted_price} {EGP()}
                    </Text>
                  </View>
                  {b.quote_note ? <Text style={styles.quoteNote}>«{b.quote_note}»</Text> : null}
                  {disc > 0 && b.quoted_price != null ? (
                    <View style={styles.discRow}>
                      <Ionicons name="ticket" size={16} color="#16A34A" />
                      <Text style={styles.discText}>{tr(`بعد خصم الكوبون (${disc} ${EGP()})`, `After coupon (−${disc} ${EGP()})`)}</Text>
                      <Text style={styles.discNet}>{Math.max(b.quoted_price - disc, 0)} {EGP()}</Text>
                    </View>
                  ) : null}
                  <CouponField bookingId={b.id} value={coupon} price={b.quoted_price} onApplied={(id, d) => { setCoupon(id); setDisc(d); }} />

                  {confirmNo ? (
                    <>
                      <Text style={styles.reasonLbl}>{tr('ليه رافض العرض؟', 'Why are you declining?')}</Text>
                      <View style={styles.reasonChips}>
                        {REJECT_REASONS.map((r) => {
                          const on = reason === L(r);
                          return (
                            <Pressable key={r.en} onPress={() => setReason(on ? '' : L(r))} style={[styles.rChip, on && styles.rChipOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                              <Text style={[styles.rChipText, on && styles.rChipTextOn]}>{L(r)}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                      <TextInput
                        value={reason}
                        onChangeText={setReason}
                        placeholder={tr('أو اكتب السبب…', 'Or write the reason…')}
                        placeholderTextColor={c.iconMuted}
                        maxLength={200}
                        multiline
                        style={[styles.reasonInput, { textAlign: isRTL ? 'right' : 'left' }]}
                      />
                      <Text style={styles.quoteWarn}>
                        {keeps
                          ? tr('لو رفضت، الطلب هيكمّل بالسعر القديم.', 'If you decline, the order continues at the old price.')
                          : tr('المغسلة هتشوف السبب وممكن تبعتلك عرض تاني.', 'The laundry will see your reason and may send a new quote.')}
                      </Text>
                      <View style={styles.quoteBtns}>
                        <Pressable style={[styles.qBtn, styles.qGhost]} onPress={() => { setConfirmNo(false); setErr(''); }} disabled={!!busy}>
                          <Text style={styles.qGhostText}>{tr('رجوع', 'Back')}</Text>
                        </Pressable>
                        <Pressable style={[styles.qBtn, { backgroundColor: c.dangerText }]} onPress={() => answer(false)} disabled={!!busy}>
                          {busy === 'no' ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.qText}>{tr('تأكيد الرفض', 'Confirm decline')}</Text>}
                        </Pressable>
                      </View>
                    </>
                  ) : (
                    <View style={styles.quoteBtns}>
                      <Pressable style={[styles.qBtn, styles.qGhost]} onPress={() => setConfirmNo(true)} disabled={!!busy}>
                        <Text style={styles.qGhostText}>{tr('رفض', 'Decline')}</Text>
                      </Pressable>
                      <Pressable style={styles.qWrap} onPress={() => answer(true)} disabled={!!busy}>
                        <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.qBtn}>
                          {busy === 'yes' ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.qText}>{tr('موافقة', 'Approve')}</Text>}
                        </LinearGradient>
                      </Pressable>
                    </View>
                  )}
                  {err ? <Text style={styles.quoteWarn}>{err}</Text> : null}
                </View>
              ) : null}

              {canCancel && !cancelOpen ? (
                <Pressable onPress={() => setCancelOpen(true)} style={styles.cancelLink} accessibilityRole="button">
                  <Ionicons name="close-circle-outline" size={18} color={c.dangerText} />
                  <Text style={styles.cancelLinkText}>{tr('إلغاء الطلب', 'Cancel order')}</Text>
                </Pressable>
              ) : null}

              {canCancel && cancelOpen ? (
                <View style={styles.cancelBox}>
                  <Text style={styles.reasonLbl}>{tr('ليه عايز تلغي الطلب؟', 'Why do you want to cancel?')}</Text>
                  <View style={styles.reasonChips}>
                    {CANCEL_REASONS.map((r) => {
                      const on = cReason === L(r);
                      return (
                        <Pressable key={r.en} onPress={() => setCReason(on ? '' : L(r))} style={[styles.rChip, on && styles.rChipOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                          <Text style={[styles.rChipText, on && styles.rChipTextOn]}>{L(r)}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <TextInput
                    value={cReason}
                    onChangeText={setCReason}
                    placeholder={tr('أو اكتب السبب…', 'Or write the reason…')}
                    placeholderTextColor={c.iconMuted}
                    maxLength={200}
                    multiline
                    style={[styles.reasonInput, { textAlign: isRTL ? 'right' : 'left' }]}
                  />
                  {b.status !== 'pending' ? (
                    <Text style={styles.quoteWarn}>{tr('المغسلة هيوصلها إن الطلب اتلغى.', 'The laundry will be notified.')}</Text>
                  ) : null}
                  <View style={styles.quoteBtns}>
                    <Pressable style={[styles.qBtn, styles.qGhost]} onPress={() => { setCancelOpen(false); setCErr(''); }} disabled={cBusy}>
                      <Text style={styles.qGhostText}>{tr('رجوع', 'Back')}</Text>
                    </Pressable>
                    <Pressable style={[styles.qBtn, { backgroundColor: c.dangerText }]} onPress={doCancel} disabled={cBusy}>
                      {cBusy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.qText}>{tr('تأكيد الإلغاء', 'Confirm cancel')}</Text>}
                    </Pressable>
                  </View>
                  {cErr ? <Text style={styles.quoteWarn}>{cErr}</Text> : null}
                </View>
              ) : null}
            </ScrollView>
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}

type Filter = 'all' | 'current' | 'done';

// هيكل كارت الطلب: نفس الكارت الزجاجي والصورة والعنوان والحالة وشريط التقدّم والسطر اللي تحت
function OrderCardSkeleton() {
  const { c, styles } = useStyles();
  const sheen = c.isDark ? (['rgba(255,255,255,0.08)', 'rgba(255,255,255,0)'] as const) : (['rgba(255,255,255,0.7)', 'rgba(255,255,255,0)'] as const);
  return (
    <View style={[styles.card, WEB_GLASS]}>
      {Platform.OS === 'ios' ? <BlurView intensity={28} tint={c.isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} /> : null}
      <LinearGradient colors={sheen} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.cardSheen} />
      <View style={styles.topRow}>
        <Skeleton width={46} height={46} radius={14} />
        <View style={{ flex: 1 }}>
          <SkeletonText style={styles.title} width="65%" />
          <SkeletonText style={styles.sub} width="45%" />
        </View>
        <Skeleton width={78} height={24} radius={999} />
      </View>
      <View style={{ marginTop: 12 }}>
        <View style={styles.trk}>
          {STEPS.map((_, i) => (
            <View key={i} style={[styles.trkItem, i === STEPS.length - 1 && { flex: 0 }]}>
              <View style={styles.dot} />
              {i < STEPS.length - 1 ? <View style={styles.line} /> : null}
            </View>
          ))}
        </View>
        <View style={styles.trkLabels}>
          {STEPS.map((_, i) => (
            <SkeletonText key={i} style={styles.trkLabel} width={44} />
          ))}
        </View>
      </View>
      <View style={styles.foot}>
        <Skeleton width={58} height={20} radius={999} />
        <SkeletonText style={styles.price} width={70} />
      </View>
    </View>
  );
}

export default function Orders() {
  const { c, styles } = useStyles();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const uid = session?.user.id ?? '';
  const [list, setList] = useState<Booking[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [headH, setHeadH] = useState(170);

  // الحجوزات اللي مستنية ردك تظهر الأول
  const load = useCallback(
    (force = false) => {
      if (!uid) return Promise.resolve();
      return getMyBookings(uid, force).then((l) =>
        setList([...l].sort((a, b) => Number(b.status === AWAITING) - Number(a.status === AWAITING))),
      );
    },
    [uid],
  );
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  useOnPush(useCallback(() => void load(true), [load]));
  const refreshControl = usePullRefresh(() => load(true), headH); // السحب لتحت = من السيرفر على طول

  // جاي من إشعار (?open=<رقم الحجز>) → افتح الطلب ده على طول
  const { open: openParam } = useLocalSearchParams<{ open?: string }>();
  const tried = useRef<string | null>(null);
  useEffect(() => {
    if (!openParam || !list) return;
    if (list.some((b) => b.id === openParam)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- open the order from ?open= once the list is loaded
      setOpenId(openParam);
      router.setParams({ open: undefined });
      return;
    }
    // مش في القايمة المتخزنة (حجز جديد) → نحدّث مرة واحدة
    if (tried.current !== openParam) {
      tried.current = openParam;
      load(true);
      return;
    }
    router.setParams({ open: undefined });
  }, [openParam, list, load]);

  // طلب اتسلّم قريب ولسه ماتقيّمش: نفتحه لوحده مرة واحدة (بيتسجل على الجهاز)
  const nudged = useRef(false);
  useEffect(() => {
    if (!list || openId || openParam || nudged.current) return;
    nudged.current = true; // مرة واحدة بس في كل فتحة للشاشة
    let alive = true;
    void takeRateNudge(list).then((id) => {
      if (alive && id) setOpenId(id);
    });
    return () => {
      alive = false;
    };
  }, [list, openId, openParam]);

  const all = list ?? [];
  const current = all.filter((b) => CURRENT.includes(b.status));
  const done = all.filter((b) => !CURRENT.includes(b.status));
  const shown = filter === 'current' ? current : filter === 'done' ? done : all;
  const open = list?.find((b) => b.id === openId) ?? null;
  const TABS: { key: Filter; label: string; n: number }[] = [
    { key: 'all', label: tr('الكل', 'All'), n: all.length },
    { key: 'current', label: tr('الحالية', 'Active'), n: current.length },
    { key: 'done', label: tr('المنتهية', 'Past'), n: done.length },
  ];

  return (
    <View style={styles.page}>
      <GlowBg />
      <ScrollView
        refreshControl={refreshControl}
        style={StyleSheet.absoluteFill}
        contentContainerStyle={[styles.listContent, { paddingTop: headH + 14, paddingBottom: Math.max(insets.bottom, 12) + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.body}>
          {list === null ? [0, 1, 2].map((i) => <OrderCardSkeleton key={i} />) : null}
          {list !== null && shown.length === 0 ? (
            <View style={styles.emptyWrap}>
              <View style={styles.emptyIcon}>
                <Ionicons name="receipt-outline" size={30} color={c.accentText} />
              </View>
              <Text style={styles.emptyTitle}>{all.length ? tr('مفيش طلبات هنا', 'Nothing here') : tr('لا توجد طلبات بعد', 'No orders yet')}</Text>
              {!all.length ? <Text style={styles.emptySub}>{tr('ابدأ أول طلب غسيل من الرئيسية', 'Start your first carpet wash from Home')}</Text> : null}
            </View>
          ) : null}
          {shown.map((b) => (
            <OrderCard key={b.id} b={b} onOpen={() => setOpenId(b.id)} />
          ))}
        </View>
      </ScrollView>

      <View onLayout={(e) => setHeadH(e.nativeEvent.layout.height)} style={[styles.header, WEB_FROST, { paddingTop: insets.top + 12 }]}>
        {Platform.OS === 'ios' ? <BlurView intensity={40} tint="default" style={StyleSheet.absoluteFill} /> : null}
        <LinearGradient colors={c.gradient} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={[StyleSheet.absoluteFill, { opacity: Platform.OS === 'android' ? 0.95 : 0.74 }]} />
        <View style={styles.glow} />
        <View style={styles.glow2} />
        <LinearGradient colors={['rgba(255,255,255,0.22)', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.sheen} />
        <View style={styles.headInner}>
          <View style={styles.headRow}>
            <View style={{ flex: 1, alignItems: 'flex-start' }}>
              <Text style={styles.hTitle}>{tr('طلباتي', 'My Orders')}</Text>
              <Text style={styles.hSub}>{tr('تابع حجوزاتك خطوة بخطوة', 'Track your bookings step by step')}</Text>
            </View>
            {list ? (
              <View style={styles.countPill}>
                <Text style={styles.countText}>{all.length}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.tabs}>
            {TABS.map((t) => {
              const on = filter === t.key;
              return (
                <Pressable key={t.key} onPress={() => setFilter(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[styles.tab, on && styles.tabOn]}>
                  <Text style={[styles.tabText, on && styles.tabTextOn]} numberOfLines={1}>
                    {t.label} · {t.n}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
      {open ? <OrderSheet b={open} onClose={() => setOpenId(null)} onChanged={() => load(true)} /> : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    page: { flex: 1 },
    body: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 12 },
    header: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 20, paddingBottom: 16, zIndex: 1, overflow: 'hidden', borderWidth: 1, borderTopWidth: 0, borderColor: 'rgba(255,255,255,0.28)', borderBottomLeftRadius: 30, borderBottomRightRadius: 30 },
    sheen: { position: 'absolute', top: 0, left: 0, right: 0, height: '65%', pointerEvents: 'none' },
    glow: { position: 'absolute', width: 260, height: 260, borderRadius: 130, top: -120, left: -80, backgroundColor: 'rgba(255,255,255,0.10)', pointerEvents: 'none' },
    glow2: { position: 'absolute', width: 180, height: 180, borderRadius: 90, bottom: -90, right: -50, backgroundColor: 'rgba(255,255,255,0.07)', pointerEvents: 'none' },
    headInner: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 14 },
    headRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    hTitle: { fontFamily: fonts.bold, fontSize: 24, color: '#FFFFFF' },
    hSub: { fontFamily: fonts.regular, fontSize: 13, color: 'rgba(255,255,255,0.85)', marginTop: 2 },
    tabs: { flexDirection: 'row', gap: 8 },
    tab: { flex: 1, height: 38, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' },
    tabOn: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
    tabText: { fontFamily: fonts.semibold, fontSize: 13, color: '#FFFFFF' },
    tabTextOn: { fontFamily: fonts.bold, color: c.accent },
    countPill: { paddingHorizontal: 11, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.18)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' },
    countText: { fontFamily: fonts.bold, fontSize: 13, color: '#FFFFFF' },
    listContent: { paddingHorizontal: 16 },
    center: { alignItems: 'center', justifyContent: 'center' },

    card: {
      padding: 13,
      borderRadius: 22,
      overflow: 'hidden',
      backgroundColor: c.isDark ? 'rgba(30,36,52,0.55)' : Platform.OS === 'android' ? 'rgba(255,255,255,0.86)' : 'rgba(255,255,255,0.5)',
      borderWidth: 1,
      borderColor: c.isDark ? 'rgba(255,255,255,0.12)' : Platform.OS === 'android' ? c.accentBorder : 'rgba(255,255,255,0.9)',
    },
    cardHover: { borderColor: rgba(c.accent, 0.45) },
    cardSheen: { position: 'absolute', top: 0, left: 0, right: 0, height: '55%', pointerEvents: 'none' },
    cardHot: { borderWidth: 1.5, borderColor: '#7C3AED' },
    topRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
    thumb: { overflow: 'hidden', backgroundColor: c.fieldBg },
    title: { fontFamily: fonts.bold, fontSize: 15.5, color: c.text },
    sub: { fontFamily: fonts.regular, fontSize: 12.5, color: c.textSecondary, marginTop: 1 },
    badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, maxWidth: 150 },
    badgeText: { fontFamily: fonts.semibold, fontSize: 11 },
    quote: {
      marginTop: 11,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: 13,
      backgroundColor: 'rgba(124,58,237,0.1)',
    },
    quoteText: { fontFamily: fonts.semibold, fontSize: 13, color: '#7C3AED' },
    quoteVal: { fontFamily: fonts.bold, fontSize: 14, color: '#7C3AED' },
    when: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
    whenText: { fontFamily: fonts.regular, fontSize: 12.5, color: c.textSecondary },
    trk: { flexDirection: 'row', alignItems: 'center' },
    trkItem: { flex: 1, flexDirection: 'row', alignItems: 'center' },
    dot: { width: 11, height: 11, borderRadius: 6, backgroundColor: c.isDark ? 'rgba(255,255,255,0.15)' : '#D5DEEE' },
    dotOn: { backgroundColor: c.accent },
    line: { flex: 1, height: 2.5, borderRadius: 2, backgroundColor: c.isDark ? 'rgba(255,255,255,0.12)' : '#D5DEEE' },
    lineOn: { backgroundColor: c.accent },
    trkLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 5 },
    trkLabel: { fontFamily: fonts.regular, fontSize: 10.5, color: c.textSecondary },
    trkLabelOn: { fontFamily: fonts.semibold, color: c.accentText },
    foot: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 12,
      paddingTop: 10,
      borderTopWidth: 1,
      borderStyle: 'dashed',
      borderTopColor: c.accentBorder,
    },
    numPill: { paddingHorizontal: 10, paddingVertical: 2, borderRadius: 999, backgroundColor: c.accentSoft },
    numText: { fontFamily: fonts.bold, fontSize: 12, color: c.accentText, letterSpacing: 0.5 },
    price: { fontFamily: fonts.bold, fontSize: 15, color: c.accentText },
    ratePill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(245,158,11,0.14)' },
    rateText: { fontFamily: fonts.semibold, fontSize: 12, color: c.isDark ? '#FBBF24' : '#B45309' },
    priceMuted: { fontFamily: fonts.regular, fontSize: 13, color: c.textSecondary },

    // النافذة
    backdrop: { backgroundColor: 'rgba(5,15,35,0.5)' },
    wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, pointerEvents: 'box-none' },
    sheet: {
      width: '100%',
      maxWidth: 420,
      maxHeight: '85%',
      borderRadius: 24,
      borderWidth: 1.5,
      overflow: 'hidden',
      shadowOpacity: 0.3,
      shadowRadius: 24,
      shadowOffset: { width: 0, height: 10 },
      elevation: 12,
    },
    accent: { height: 4 },
    sheetBody: { padding: 18, gap: 14 },
    sheetTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 18, color: c.text },
    close: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accentSoft },
    badgeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    details: { gap: 10, padding: 14, borderRadius: 16, backgroundColor: c.fieldBg, borderWidth: 1, borderColor: c.fieldBorder },
    dRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    dIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accentSoft },
    dLabel: { fontFamily: fonts.regular, fontSize: 13, color: c.textSecondary, minWidth: 80 },
    dValue: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: c.ink, textAlign: isRTL ? 'left' : 'right' },
    reason: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 14, backgroundColor: c.dangerBg, borderWidth: 1, borderColor: c.dangerBorder },
    reasonText: { flex: 1, fontFamily: fonts.semibold, fontSize: 13.5, color: c.dangerText },
    quoteBox: { padding: 14, borderRadius: 16, backgroundColor: 'rgba(124,58,237,0.08)', borderWidth: 1, borderColor: 'rgba(124,58,237,0.3)', gap: 10 },
    quoteHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    quoteTitle: { fontFamily: fonts.bold, fontSize: 14.5, color: '#7C3AED' },
    quotePrices: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    oldPrice: { fontFamily: fonts.semibold, fontSize: 14, color: c.textSecondary, textDecorationLine: 'line-through' },
    newPrice: { fontFamily: fonts.bold, fontSize: 22, color: c.ink },
    quoteNote: { fontFamily: fonts.regular, fontSize: 13.5, color: c.textSecondary },
    discRow: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 10, borderRadius: 12, backgroundColor: 'rgba(22,163,74,0.1)' },
    discText: { flex: 1, fontFamily: fonts.semibold, fontSize: 13, color: '#16A34A' },
    discNet: { fontFamily: fonts.bold, fontSize: 20, color: '#16A34A' },
    quoteWarn: { fontFamily: fonts.semibold, fontSize: 13, color: c.dangerText },
    reasonInfo: { backgroundColor: c.accentSoft, borderColor: c.accentBorder },
    reasonLbl: { fontFamily: fonts.bold, fontSize: 13.5, color: c.text },
    reasonChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    rChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: c.accentBorder, backgroundColor: c.isDark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.7)' },
    rChipOn: { backgroundColor: c.accent, borderColor: c.accent },
    rChipText: { fontFamily: fonts.semibold, fontSize: 12.5, color: c.text },
    rChipTextOn: { color: '#FFFFFF' },
    reasonInput: {
      minHeight: 64,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.accentBorder,
      backgroundColor: c.fieldBg,
      fontFamily: fonts.regular,
      fontSize: 14,
      color: c.text,
      textAlignVertical: 'top',
      ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
    },
    quoteBtns: { flexDirection: 'row', gap: 10 },
    qWrap: { flex: 1 },
    qBtn: { flex: 1, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    qGhost: { backgroundColor: c.chipBg, borderWidth: 1, borderColor: c.chipBorder },
    qGhostText: { fontFamily: fonts.bold, fontSize: 14, color: c.ink },
    qText: { fontFamily: fonts.bold, fontSize: 14, color: '#FFFFFF' },
    cancelLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 44, borderRadius: 14, borderWidth: 1, borderColor: c.dangerBorder, backgroundColor: c.dangerBg },
    cancelLinkText: { fontFamily: fonts.bold, fontSize: 14, color: c.dangerText },
    cancelBox: { padding: 14, borderRadius: 16, backgroundColor: c.dangerBg, borderWidth: 1, borderColor: c.dangerBorder, gap: 10 },

    emptyWrap: { alignItems: 'center', marginTop: 48, gap: 10 },
    emptyIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accentSoft, borderWidth: 1.5, borderColor: c.accentBorder },
    emptyTitle: { fontFamily: fonts.bold, fontSize: 17, color: c.text },
    emptySub: { fontFamily: fonts.regular, fontSize: 13.5, color: c.textSecondary, textAlign: 'center' },
  });

// ===== ستايل الشريط الزجاجي لنافذة التفاصيل =====
const SG = StyleSheet.create({
  band: { paddingTop: 16, paddingBottom: 16, paddingHorizontal: 16, overflow: 'hidden', borderBottomLeftRadius: 22, borderBottomRightRadius: 22 },
  bandRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  ring: { padding: 2, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.9)' },
  close: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)' },
  sheen: { position: 'absolute', top: 0, left: 0, right: 0, height: '65%', pointerEvents: 'none' },
  glow: { position: 'absolute', width: 220, height: 220, borderRadius: 110, top: -110, left: -70, backgroundColor: 'rgba(255,255,255,0.10)', pointerEvents: 'none' },
  glow2: { position: 'absolute', width: 160, height: 160, borderRadius: 80, bottom: -80, right: -40, backgroundColor: 'rgba(255,255,255,0.07)', pointerEvents: 'none' },
});
