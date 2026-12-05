import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ticket } from '@/components/coins/Ticket';
import { Skeleton, SkeletonText } from '@/components/ui/Skeleton';
import { tr } from '@/i18n';
import { invalidateBookings } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts } from '@/theme';

export type MyCoupon = { id: string; coupon_type: 'amount' | 'percent'; coupon_value: number; max_discount: number | null; source: string; expires_at: string };

export function couponLabel(cp: MyCoupon) {
  const v = Number(cp.coupon_value);
  return cp.coupon_type === 'percent' ? tr(`خصم ${v}%`, `${v}% off`) : tr(`خصم ${v} ج`, `${v} EGP off`);
}

const GOLD = '#E5A800';
const ERRORS: Record<string, [string, string]> = {
  COUPON_EXPIRED: ['الكوبون ده انتهى', 'This coupon has expired'],
  COUPON_IN_USE: ['الكوبون ده مستخدم في طلب تاني', 'This coupon is used on another order'],
  COUPON_LOCKED: ['مينفعش تغيّر الكوبون دلوقتي', "You can't change the coupon now"],
};

// سبب رفض الكوبون بالعربي/الإنجليزي (بيتستخدم كمان في صفحة الحجز)
export function couponErrText(message: string | undefined): string {
  const key = Object.keys(ERRORS).find((k) => (message ?? '').includes(k));
  const m = key ? ERRORS[key] : (['حصلت مشكلة، حاول تاني', 'Something went wrong, try again'] as [string, string]);
  return tr(m[0], m[1]);
}

const keyOf = (cp: MyCoupon) => `${cp.coupon_type}|${Number(cp.coupon_value)}|${cp.max_discount ?? ''}|${cp.source}`;
const dateText = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}`;
};

// bookingId موجود = بيحفظ على الطلب فورًا. من غيره (صفحة الحجز) = اختيار بس.
export function CouponField({ bookingId, value, price, onApplied }: {
  bookingId?: string;
  value: string | null;
  price?: number | null;
  onApplied: (id: string | null, discount: number) => void;
}) {
  const { c } = useTheme();
  const [all, setList] = useState<MyCoupon[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let live = true;
    let q = supabase
      .from('user_coupons')
      .select('id, coupon_type, coupon_value, max_discount, source, expires_at')
      .eq('status', 'active')
      .order('expires_at');
    q = bookingId ? q.or(`booking_id.is.null,booking_id.eq.${bookingId}`) : q.is('booking_id', null);
    q.then(({ data }) => {
      if (!live) return;
      setList((data ?? []) as MyCoupon[]);
    });
    return () => { live = false; };
    // مرة واحدة لكل طلب — اختيار كوبون مش محتاج نعيد تحميل القايمة
  }, [bookingId]);

  const pick = async (id: string | null) => {
    if (busy) return;
    setErr('');
    if (!bookingId) return onApplied(id, 0);
    setBusy(id ?? 'none');
    const { data, error } = await supabase.rpc('set_booking_coupon', { p_booking: bookingId, p_coupon: id });
    setBusy(null);
    if (error) {
      return setErr(couponErrText(error.message));
    }
    invalidateBookings();
    onApplied(id, Number((data as { discount_amount?: number } | null)?.discount_amount ?? 0));
  };

  if (all === null) return <CouponFieldSkeleton />;
  // المنتهي بيستخبى، إلا لو هو المختار على الطلب
  // eslint-disable-next-line react-hooks/purity -- expiry check at render time is intended
  const now = Date.now();
  const list = all.filter((cp) => cp.id === value || new Date(cp.expires_at).getTime() > now);

  if (list.length === 0) {
    return (
      <View style={st.empty}>
        <Ionicons name="ticket-outline" size={16} color={c.iconMuted} />
        <Text style={[st.small, { color: c.textSecondary, flex: 1 }]}>
          {tr('مفيش كوبونات دلوقتي. اكسب كوبونات من صفحة العملات', 'No coupons yet. Earn them on the Coins page')}
        </Text>
      </View>
    );
  }

  // الكوبونات المتشابهة تتجمع في كارت واحد عليه ×العدد (المختار دايمًا أول واحد في مجموعته)
  const groups: MyCoupon[][] = [];
  const seen = new Map<string, MyCoupon[]>();
  for (const cp of list) {
    const k = keyOf(cp);
    const g = seen.get(k);
    if (g) {
      if (cp.id === value) g.unshift(cp);
      else g.push(cp);
    } else {
      const ng = [cp];
      seen.set(k, ng);
      groups.push(ng);
    }
  }

  return (
    <View style={st.wrap}>
      <View style={st.head}>
        <Ionicons name="ticket" size={18} color={c.accentText} />
        <Text style={[st.title, { color: c.ink }]}>{tr('كوبونات الخصم', 'Discount coupons')}</Text>
        {value ? (
          <View style={[st.on, { backgroundColor: c.accent }]}>
            <Text style={st.onTxt}>{tr('متطبّق', 'Applied')}</Text>
          </View>
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.row}>
        {groups.map((g) => {
          const cp = g[0];
          const on = value === cp.id;
          const gold = cp.source === 'wheel';
          return (
            <Pressable
              key={cp.id}
              onPress={() => void pick(on ? null : cp.id)}
              disabled={busy !== null}
              style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [
                st.tile,
                {
                  borderColor: on ? (gold ? GOLD : c.accent) : hovered ? c.accent : c.accentBorder,
                  backgroundColor: c.accentSoft,
                  borderWidth: on ? 2 : 1.5,
                  shadowColor: gold ? GOLD : c.accent,
                  shadowOpacity: on ? 0.28 : 0,
                },
                { outlineStyle: 'none' } as object,
              ]}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
            >
              <Ticket type={cp.coupon_type} value={cp.coupon_value} width={128} height={62} tone={gold ? 'gold' : 'blue'} />
              <Text style={[st.sub, { color: c.textSecondary }]}>
                {cp.max_discount ? tr(`خصم لحد ${Number(cp.max_discount)}ج`, `up to EGP ${Number(cp.max_discount)}`) : tr('خصم على الطلب', 'off your order')}
              </Text>
              <Text style={[st.exp, { color: c.iconMuted }]}>{tr(`صالح لحد ${dateText(cp.expires_at)}`, `Valid until ${dateText(cp.expires_at)}`)}</Text>

              {g.length > 1 ? (
                <View style={[st.count, { backgroundColor: c.ink }]}>
                  <Text style={st.countTxt}>×{g.length}</Text>
                </View>
              ) : null}
              {on || busy === cp.id ? (
                <View style={[st.check, { backgroundColor: gold ? GOLD : c.accent }]}>
                  {busy === cp.id ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="checkmark" size={15} color="#FFFFFF" />}
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>

      <Text style={[st.small, { color: c.textSecondary }]}>
        {value
          ? tr('دوس على الكوبون تاني لو عايز تشيله', 'Tap it again to remove it')
          : price == null
            ? tr('اختار كوبون، والخصم هيتحسب لما عرض السعر يوصل', 'Pick one; the discount applies when the quote arrives')
            : tr('اختار كوبون والخصم يتحسب على طول', 'Pick a coupon to apply it')}
      </Text>
      {err ? <Text style={[st.small, { color: c.dangerText }]}>{err}</Text> : null}
    </View>
  );
}

// هيكل الكوبونات لحد ما توصل: نفس العنوان ومقاس الكروت (كارتين) وسطر الشرح
function CouponFieldSkeleton() {
  const { c } = useTheme();
  return (
    <View style={st.wrap}>
      <View style={st.head}>
        <Ionicons name="ticket" size={18} color={c.accentText} />
        <Text style={[st.title, { color: c.ink }]}>{tr('كوبونات الخصم', 'Discount coupons')}</Text>
      </View>
      <View style={[st.row, { flexDirection: 'row', overflow: 'hidden' }]}>
        {[0, 1].map((i) => (
          <View key={i} style={[st.tile, { borderWidth: 1.5, borderColor: c.accentBorder, backgroundColor: c.accentSoft }]}>
            <Skeleton width={128} height={62} radius={12} />
            <SkeletonText style={st.sub} width={86} />
            <SkeletonText style={st.exp} width={70} />
          </View>
        ))}
      </View>
      <SkeletonText style={st.small} width="70%" />
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontFamily: fonts.bold, fontSize: 15, flex: 1 },
  on: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
  onTxt: { fontFamily: fonts.bold, fontSize: 11.5, color: '#FFFFFF' },
  row: { gap: 10, paddingVertical: 6, paddingHorizontal: 2 },
  tile: {
    width: 156,
    borderRadius: 18,
    paddingTop: 14,
    paddingBottom: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
    gap: 3,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 14,
  },
  sub: { fontFamily: fonts.semibold, fontSize: 12, marginTop: 6 },
  exp: { fontFamily: fonts.regular, fontSize: 11 },
  count: { position: 'absolute', top: 6, left: 6, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  countTxt: { fontFamily: fonts.bold, fontSize: 11, color: '#FFFFFF' },
  check: { position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  small: { fontFamily: fonts.regular, fontSize: 12 },
  empty: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
