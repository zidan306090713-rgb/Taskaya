import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { ReactNode, useEffect, useMemo, useState } from 'react';
import { Animated, Linking, Platform, Pressable, ScrollView, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Skeleton, SkeletonText } from '@/components/ui/Skeleton';
import { StickyBar } from '@/components/ui/StickyBar';
import { Stars } from '@/components/orders/RateBox';
import { useEntrance, useFocusHide } from '@/hooks/use-screen-entrance';
import { isRTL, lang, tr } from '@/i18n';
import { getProvider, isOpen, peekProvider, ProviderSvc, seedProviderService, unitText } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts, Palette } from '@/theme';

const PRICING: Record<string, { ar: string; en: string }> = {
  fixed: { ar: 'سعر ثابت', en: 'Fixed price' },
  starting_from: { ar: 'يبدأ من', en: 'Starting from' },
  custom_quote: { ar: 'بعرض سعر', en: 'By quote' },
};
const duration = (m: number | null | undefined) => {
  if (!m) return null;
  if (m < 60) return tr(`${m} دقيقة`, `${m} min`);
  const h = Math.round((m / 60) * 10) / 10;
  return tr(`${h} ساعة`, `${h} h`);
};

const WEB_GLASS =
  Platform.OS === 'web'
    ? ({ backdropFilter: 'blur(14px) saturate(160%)', WebkitBackdropFilter: 'blur(14px) saturate(160%)', transition: 'border-color .2s ease, background-color .2s ease, transform .2s ease' } as any)
    : null;
const WEB_BTN = Platform.OS === 'web' ? ({ backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)' } as any) : null;
const NO_OUTLINE = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null;

// تاريخ قصير للتقييمات: 12/6 (أرقام لاتيني)
const shortDate = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : `${d.getDate()}/${d.getMonth() + 1}`;
};

// "بكرة" / "يوم الخميس 12/6" — أرقام لاتيني زي باقي التطبيق
function backText(d: Date): string {
  const day0 = new Date(); day0.setHours(0, 0, 0, 0);
  const that = new Date(d); that.setHours(0, 0, 0, 0);
  const diff = Math.round((that.getTime() - day0.getTime()) / 86_400_000);
  if (diff <= 0) return tr('النهارده', 'today');
  if (diff === 1) return tr('بكرة', 'tomorrow');
  const wd = d.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US', { weekday: 'long' });
  return tr(`يوم ${wd} ${d.getDate()}/${d.getMonth() + 1}`, `on ${wd} ${d.getDate()}/${d.getMonth() + 1}`);
}

/** كارت زجاجي بنفس قيم ProviderRow (طبقة الـ blur مقصوصة لوحدها عشان اللوجو يقدر يطلع برّه الكارت) */
function Glass({ style, radius = 18, children }: { style?: StyleProp<ViewStyle>; radius?: number; children?: ReactNode }) {
  const { c } = useTheme();
  const sheen = c.isDark ? (['rgba(255,255,255,0.08)', 'rgba(255,255,255,0)'] as const) : (['rgba(255,255,255,0.7)', 'rgba(255,255,255,0)'] as const);
  return (
    <View
      style={[
        {
          borderRadius: radius,
          borderWidth: 1,
          backgroundColor: c.isDark ? 'rgba(30,36,52,0.55)' : Platform.OS === 'android' ? 'rgba(255,255,255,0.86)' : 'rgba(255,255,255,0.5)',
          borderColor: c.isDark ? 'rgba(255,255,255,0.12)' : Platform.OS === 'android' ? c.accentBorder : 'rgba(255,255,255,0.9)',
        },
        WEB_GLASS,
        style,
      ]}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden', pointerEvents: 'none' }]}>
        {Platform.OS === 'ios' ? <BlurView intensity={28} tint={c.isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} /> : null}
        <LinearGradient colors={sheen} style={{ height: '55%' }} />
      </View>
      {children}
    </View>
  );
}

/** سطر في كارت بيانات المغسلة: أيقونة + عنوان صغير + المحتوى */
function InfoRow({ icon, label, last, children }: { icon: keyof typeof Ionicons.glyphMap; label: string; last?: boolean; children: ReactNode }) {
  const { c } = useTheme();
  const styles = useMemo(() => makeStyles(c), [c]);
  return (
    <View style={[styles.infoRow, !last && styles.infoSep]}>
      <View style={styles.infoIcon}>
        <Ionicons name={icon} size={17} color={c.accentText} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.infoLbl}>{label}</Text>
        {children}
      </View>
    </View>
  );
}

/** صفحة مقدم الخدمة: غلاف + كارت زجاجي + إحصائيات + الخدمات + شريط "احجز الآن" ثابت */
export default function ProviderScreen() {
  const { c } = useTheme();
  const styles = useMemo(() => makeStyles(c), [c]);
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const uid = session?.user.id;
  const router = useRouter();

  // لو الكارت اتلمس قبل كده: الصفحة جاهزة فورًا
  const [data, setData] = useState(() => peekProvider(id));
  const [sel, setSel] = useState<string | undefined>(() => peekProvider(id)?.services?.[0]?.id);
  const [failed, setFailed] = useState(false);
  const [now] = useState(Date.now);
  const bodyAnim = useEntrance(60);
  const hide = useFocusHide();

  useEffect(() => {
    let alive = true;
    getProvider(id)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setSel((s) => s ?? d.services[0]?.id);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [id, uid]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const floatBtn = (side: 'start' | 'end', icon: keyof typeof Ionicons.glyphMap, label: string, onPress?: () => void) => {
    const atRight = side === 'start' ? isRTL : !isRTL;
    return (
      <Pressable onPress={onPress} style={[styles.float, WEB_BTN, { top: insets.top + 10 }, atRight ? { right: 14 } : { left: 14 }]} accessibilityLabel={label}>
        {Platform.OS === 'ios' ? <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} /> : null}
        <Ionicons name={icon} size={20} color="#FFFFFF" />
      </Pressable>
    );
  };
  const backBtn = floatBtn('start', isRTL ? 'arrow-forward' : 'arrow-back', tr('رجوع', 'Back'), back);

  const p = data?.profile;
  if (!p) {
    // السيرفر رد ومفيش بروفايل = المغسلة اتوقفت أو مش موجودة (مش هنفضل نحمّل على طول)
    const gone = !failed && data != null && data.services != null;
    if (!gone && !failed) {
      return (
        <View style={[{ flex: 1 }, hide]}>
          <Stack.Screen options={{ headerShown: false }} />
          <ProviderPageSkeleton top={insets.top} />
          {backBtn}
        </View>
      );
    }
    return (
      <View style={[{ flex: 1, paddingTop: insets.top + 70, paddingHorizontal: 16 }, hide]}>
        <Stack.Screen options={{ headerShown: false }} />
        {backBtn}
        {gone ? (
          <View style={styles.goneWrap}>
            <Ionicons name="storefront-outline" size={34} color={c.accentText} />
            <Text style={styles.goneTitle}>{tr('المغسلة دي مش متاحة', 'This laundry is not available')}</Text>
            <Pressable onPress={back} style={[styles.goneBtn, NO_OUTLINE]} accessibilityRole="button">
              <Text style={styles.goneBtnText}>{tr('رجوع', 'Go back')}</Text>
            </Pressable>
          </View>
        ) : (
          <Text style={styles.muted}>{tr('تعذّر التحميل، حاول تاني', 'Could not load, please try again')}</Text>
        )}
      </View>
    );
  }

  const services = data?.services ?? null;
  const reviews = data?.reviews ?? [];
  const coverUri = p.cover_url ?? null;
  const logoUri = p.logo_url ?? null;
  const svcName = (s: ProviderSvc) => (lang === 'ar' ? s.services.name_ar : s.services.name_en);
  const unit = unitText(p.price_unit);
  const priceOf = (s: ProviderSvc) =>
    s.pricing_model === 'custom_quote' || s.base_price == null ? tr('حسب العرض', 'Custom quote') : `${s.base_price} ${tr('ج.م', 'EGP')}${unit ? ` ${unit}` : ''}`;
  const chosen = services?.find((x) => x.id === sel) ?? null;
  // نفس سعر كارت الرئيسية: price_from، ولو مش متسجل نرجع لسعر الخدمة
  const firstPriced = services?.find((x) => x.pricing_model !== 'custom_quote' && x.base_price != null);
  const priceFrom = p.price_from ?? firstPriced?.base_price ?? null;
  const isNew = !p.rating_count;
  const open = isOpen(p);
  const awayDate = !open && p.away_until && Date.parse(p.away_until) > now ? new Date(p.away_until) : null;
  const BG = c.isDark ? '#060D20' : '#F4F6FA';
  const mapUrl = p.latitude != null && p.longitude != null ? `https://www.google.com/maps/search/?api=1&query=${p.latitude},${p.longitude}` : null;
  const hasInfo = priceFrom != null || !!p.hours || !!p.business_address || !!mapUrl || !!p.how_it_works;

  const book = () => {
    if (!chosen || !open) return;
    seedProviderService({
      id: chosen.id,
      provider_id: p.id,
      pricing_model: chosen.pricing_model,
      base_price: chosen.base_price,
      estimated_duration_minutes: chosen.estimated_duration_minutes,
      provider_profiles: { business_name: p.business_name, is_available: p.is_available, away_until: p.away_until ?? null, hours: p.hours ?? null },
      services: chosen.services,
    });
    router.push(`/booking/${chosen.id}`);
  };

  const stat = (icon: keyof typeof Ionicons.glyphMap, color: string, value: string, label: string) => (
    <View style={styles.stat}>
      <View style={styles.statTop}>
        <Ionicons name={icon} size={14} color={color} />
        <Text style={styles.statVal} numberOfLines={1}>{value}</Text>
      </View>
      <Text style={styles.statLbl} numberOfLines={1}>{label}</Text>
    </View>
  );

  return (
    <View style={[{ flex: 1 }, hide]}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 120 }} showsVerticalScrollIndicator={false}>
        {/* ===== الغلاف: بيدوب في خلفية الصفحة من تحت ===== */}
        <View style={[styles.cover, { height: 290 + insets.top }]}>
          {coverUri ? (
            <Image source={{ uri: coverUri }} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" transition={200} />
          ) : (
            <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          )}
          <LinearGradient colors={['rgba(5,12,32,0.45)', 'rgba(5,12,32,0)']} locations={[0, 0.3]} style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]} />
          <LinearGradient colors={[BG + '00', BG + 'B3', BG]} locations={[0.55, 0.85, 1]} style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]} />
        </View>

        <Animated.View style={[styles.inner, bodyAnim]}>
          {/* ===== كارت البيانات ===== */}
          <Glass radius={28} style={styles.who}>
            <View style={styles.logoRing}>
              <View style={styles.logo}>
                {logoUri ? (
                  <Image source={{ uri: logoUri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                ) : (
                  <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, styles.center]}>
                    <Text style={styles.logoText}>{p.business_name.charAt(0)}</Text>
                  </LinearGradient>
                )}
              </View>
            </View>
            <View style={styles.nameRow}>
              <Text style={styles.name}>{p.business_name}</Text>
              {p.is_verified ? <Ionicons name="checkmark-circle" size={22} color={c.accent} /> : null}
            </View>
            {p.owner_name && p.owner_name.trim() !== p.business_name.trim() ? (
              <View style={styles.ownerRow}>
                <Ionicons name="person-circle-outline" size={16} color={c.textSecondary} />
                <Text style={styles.owner}>{p.owner_name}</Text>
              </View>
            ) : null}
            {p.description ? <Text style={styles.desc}>{p.description}</Text> : null}

            {/* ===== صف الإحصائيات ===== */}
            <View style={styles.stats}>
              {isNew
                ? stat('sparkles', '#F59E0B', tr('جديدة', 'New'), tr('لسه بدون تقييم', 'No reviews yet'))
                : stat('star', '#F59E0B', Number(p.rating_avg).toFixed(1), `${p.rating_count} ${tr('تقييم', 'reviews')}`)}
              <View style={styles.statDiv} />
              {priceFrom != null ? (
                <>
                  {stat('pricetag', c.accent, `${priceFrom} ${tr('ج.م', 'EGP')}`, `${tr('يبدأ من', 'From')}${unit ? ` ${unit}` : ''}`)}
                  <View style={styles.statDiv} />
                </>
              ) : null}
              {open
                ? stat('ellipse', '#22C55E', tr('متاح', 'Open'), tr('دلوقتي', 'now'))
                : stat('moon', '#94A3B8', tr('مش متاح', 'Away'), tr('حاليًا', 'now'))}
            </View>
            {awayDate ? (
              <View style={styles.away}>
                <Ionicons name="moon" size={14} color="#FFFFFF" />
                <Text style={styles.awayText}>{`${tr('راجعة', 'Back')} ${backText(awayDate)}`}</Text>
              </View>
            ) : null}
            {p.is_verified ? (
              <View style={styles.verified}>
                <Ionicons name="shield-checkmark" size={13} color={c.accentText} />
                <Text style={styles.verifiedText}>{tr('حساب موثّق من تاسكاية', 'Verified by TASKAYA')}</Text>
              </View>
            ) : null}
          </Glass>

          {/* ===== التقييمات: الملخص + آخر 5 (بتستخبى لو مفيش) ===== */}
          {services === null && p.rating_count ? <ReviewsSkeleton rows={Math.min(p.rating_count, 3)} /> : null}
          {reviews.length > 0 ? (
            <Glass radius={24} style={styles.reviews}>
              <View style={styles.revHead}>
                <Text style={styles.revAvg}>{Number(p.rating_avg).toFixed(1)}</Text>
                <View style={{ gap: 3 }}>
                  <Stars value={Math.round(Number(p.rating_avg))} size={16} />
                  <Text style={styles.revCount}>{tr(`${p.rating_count} تقييم`, `${p.rating_count} reviews`)}</Text>
                </View>
              </View>
              {reviews.map((r, i) => (
                <View key={`${r.created_at}-${i}`} style={[styles.rev, i > 0 && styles.revSep]}>
                  <View style={styles.revTop}>
                    <Stars value={r.rating} size={13} />
                    <Text style={styles.revWho} numberOfLines={1}>{r.first_name || tr('عميل', 'Customer')}</Text>
                    <Text style={styles.revDate}>{shortDate(r.created_at)}</Text>
                  </View>
                  {r.comment ? <Text style={styles.revText}>{r.comment}</Text> : null}
                </View>
              ))}
            </Glass>
          ) : null}

          {/* ===== بيانات المغسلة: المكان + المواعيد + السعر + إزاي بنشتغل ===== */}
          {hasInfo ? (
            <Glass radius={24} style={styles.info}>
              {priceFrom != null ? (
                <InfoRow icon="pricetag-outline" label={tr('السعر', 'Price')}>
                  <Text style={styles.infoVal}>
                    {tr('يبدأ من ', 'From ')}
                    <Text style={styles.infoStrong}>{priceFrom} {tr('ج.م', 'EGP')}</Text> {unit}
                  </Text>
                  <Text style={styles.infoHint}>{tr('السعر النهائي بيتحدد بعد المعاينة والقياس', 'Final price is set after measuring')}</Text>
                </InfoRow>
              ) : null}
              {p.hours ? (
                <InfoRow icon="time-outline" label={tr('مواعيد العمل', 'Working hours')}>
                  <Text style={styles.infoVal}>{p.hours}</Text>
                </InfoRow>
              ) : null}
              {p.business_address || mapUrl ? (
                <InfoRow icon="location-outline" label={tr('المكان', 'Location')}>
                  {p.business_address ? <Text style={styles.infoVal}>{p.business_address}</Text> : null}
                  {mapUrl ? (
                    <Pressable onPress={() => void Linking.openURL(mapUrl)} style={[styles.mapBtn, NO_OUTLINE]} accessibilityRole="link">
                      <Ionicons name="map-outline" size={14} color={c.accentText} />
                      <Text style={styles.mapText}>{tr('افتح على الخريطة', 'Open in maps')}</Text>
                    </Pressable>
                  ) : null}
                </InfoRow>
              ) : null}
              {p.how_it_works ? (
                <InfoRow icon="sparkles-outline" label={tr('إزاي بنشتغل', 'How it works')} last>
                  <Text style={styles.infoVal}>{p.how_it_works}</Text>
                </InfoRow>
              ) : null}
            </Glass>
          ) : null}

          <View style={{ height: 16 }} />
          {services && services.length === 0 ? (
            <Text style={styles.muted}>{tr('المغسلة دي مش بتستقبل طلبات دلوقتي', 'This laundry is not taking orders right now')}</Text>
          ) : services && services.length === 1 ? null : services ? (
            services.map((s) => {
              const on = sel === s.id;
              const pricing = PRICING[s.pricing_model] ? (lang === 'ar' ? PRICING[s.pricing_model].ar : PRICING[s.pricing_model].en) : null;
              const dur = duration(s.estimated_duration_minutes);
              return (
                <Pressable key={s.id} style={[{ borderRadius: 24 }, NO_OUTLINE]} onPress={() => setSel(s.id)} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                  <Glass radius={24} style={[styles.svc, on && styles.svcOn]}>
                    <View style={[styles.tile, !on && { backgroundColor: c.accentSoft }]}>
                      {on ? <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 14 }]} /> : null}
                      <Ionicons name={on ? 'checkmark' : 'sparkles'} size={20} color={on ? '#FFFFFF' : c.accentText} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.svcName} numberOfLines={2}>{svcName(s)}</Text>
                      <View style={styles.metaRow}>
                        {pricing ? <Text style={styles.svcMeta}>{pricing}</Text> : null}
                        {pricing && dur ? <View style={styles.dot} /> : null}
                        {dur ? (
                          <View style={styles.metaRow}>
                            <Ionicons name="time-outline" size={12} color={c.textSecondary} />
                            <Text style={styles.svcMeta}>{dur}</Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                    <View style={[styles.price, on && styles.priceOn]}>
                      <Text style={styles.priceText}>{priceOf(s)}</Text>
                    </View>
                  </Glass>
                </Pressable>
              );
            })
          ) : (
            <ServicesSkeleton />
          )}
        </Animated.View>
      </ScrollView>

      {backBtn}

      <StickyBar
        label={!open ? tr('المغسلة مش متاحة حاليًا', 'This laundry is unavailable now') : chosen ? (services && services.length > 1 ? svcName(chosen) : p.business_name) : services && services.length === 0 ? tr('مفيش طلبات دلوقتي', 'Not taking orders') : tr('اختار نوع الغسيل', 'Pick a wash type')}
        value={open && chosen ? priceOf(chosen) : null}
        title={open ? tr('اطلب دلوقتي', 'Order now') : tr('مش متاحة حاليًا', 'Unavailable')}
        onPress={book}
        disabled={!chosen || !open}
      />
    </View>
  );
}

// ===== الهياكل: نفس الكروت الحقيقية بنفس المقاسات لحد ما البيانات توصل =====
function ServicesSkeleton() {
  const { c } = useTheme();
  const styles = useMemo(() => makeStyles(c), [c]);
  return (
    <>
      {[0, 1].map((i) => (
        <Glass key={i} radius={24} style={styles.svc}>
          <Skeleton width={46} height={46} radius={14} />
          <View style={{ flex: 1 }}>
            <SkeletonText style={styles.svcName} width="60%" />
            <View style={styles.metaRow}>
              <SkeletonText style={styles.svcMeta} width={90} />
            </View>
          </View>
          <View style={styles.price}>
            <SkeletonText style={styles.priceText} width={64} />
          </View>
        </Glass>
      ))}
    </>
  );
}

function ReviewsSkeleton({ rows }: { rows: number }) {
  const { c } = useTheme();
  const styles = useMemo(() => makeStyles(c), [c]);
  return (
    <Glass radius={24} style={styles.reviews}>
      <View style={styles.revHead}>
        <SkeletonText style={styles.revAvg} width={52} />
        <View style={{ gap: 3 }}>
          <Skeleton width={88} height={16} radius={6} />
          <SkeletonText style={styles.revCount} width={70} />
        </View>
      </View>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={[styles.rev, i > 0 && styles.revSep]}>
          <View style={styles.revTop}>
            <Skeleton width={73} height={13} radius={4} />
            <SkeletonText style={styles.revDate} width={80} />
          </View>
          <SkeletonText style={styles.revText} width="85%" />
        </View>
      ))}
    </Glass>
  );
}

function ProviderPageSkeleton({ top }: { top: number }) {
  const { c } = useTheme();
  const styles = useMemo(() => makeStyles(c), [c]);
  const stat = (
    <View style={styles.stat}>
      <SkeletonText style={styles.statVal} width={48} />
      <SkeletonText style={styles.statLbl} width={60} />
    </View>
  );
  return (
    <ScrollView scrollEnabled={false} contentContainerStyle={{ paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
      <Skeleton height={290 + top} radius={0} />
      <View style={styles.inner}>
        <Glass radius={28} style={styles.who}>
          <View style={styles.logoRing}>
            <Skeleton width={76} height={76} radius={24} />
          </View>
          <View style={styles.nameRow}>
            <SkeletonText style={styles.name} width={170} />
          </View>
          <SkeletonText style={styles.desc} width="75%" />
          <View style={styles.stats}>
            {stat}
            <View style={styles.statDiv} />
            {stat}
            <View style={styles.statDiv} />
            {stat}
          </View>
        </Glass>
        <View style={{ height: 16 }} />
        <ServicesSkeleton />
      </View>
    </ScrollView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    muted: { fontFamily: fonts.regular, color: c.textSecondary, textAlign: 'center' },
    reviews: { marginTop: 16, paddingHorizontal: 16, paddingVertical: 6 },
    revHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
    revAvg: { fontFamily: fonts.bold, fontSize: 34, color: c.text },
    revCount: { fontFamily: fonts.regular, fontSize: 12.5, color: c.textSecondary },
    rev: { paddingVertical: 10, gap: 4 },
    revSep: { borderTopWidth: 1, borderTopColor: c.isDark ? 'rgba(255,255,255,0.08)' : c.accentBorder },
    revTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    revWho: { flex: 1, fontFamily: fonts.semibold, fontSize: 13, color: c.text },
    revDate: { fontFamily: fonts.regular, fontSize: 12, color: c.textSecondary },
    revText: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 21, color: c.textSecondary },
    goneWrap: { alignItems: 'center', gap: 12, marginTop: 40 },
    goneTitle: { fontFamily: fonts.bold, fontSize: 17, color: c.text, textAlign: 'center' },
    goneBtn: { paddingHorizontal: 22, paddingVertical: 10, borderRadius: 999, backgroundColor: c.accent },
    goneBtnText: { fontFamily: fonts.semibold, fontSize: 14, color: '#FFFFFF' },
    away: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 6, marginTop: 12, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, backgroundColor: '#64748B' },
    awayText: { fontFamily: fonts.semibold, fontSize: 13, color: '#FFFFFF' },
    center: { alignItems: 'center', justifyContent: 'center' },
    cover: { width: '100%', overflow: 'hidden', backgroundColor: c.accentSoft },
    float: {
      position: 'absolute',
      width: 42,
      height: 42,
      borderRadius: 14,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: Platform.OS === 'ios' ? 'rgba(11,27,63,0.18)' : 'rgba(11,27,63,0.38)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.45)',
      zIndex: 5,
    },
    inner: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 14 },
    who: { marginTop: -70, paddingTop: 54, paddingBottom: 16, paddingHorizontal: 16, alignItems: 'center' },
    logoRing: {
      position: 'absolute',
      top: -44,
      alignSelf: 'center',
      padding: 4,
      borderRadius: 28,
      backgroundColor: c.isDark ? 'rgba(255,255,255,0.22)' : '#FFFFFF',
      shadowColor: c.accent,
      shadowOpacity: c.isDark ? 0.45 : 0.28,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 8 },
    },
    logo: { width: 76, height: 76, borderRadius: 24, overflow: 'hidden' },
    logoText: { fontFamily: fonts.bold, fontSize: 32, color: '#FFFFFF' },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
    name: { fontFamily: fonts.bold, fontSize: 23, color: c.text, textAlign: 'center' },
    ownerRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
    owner: { fontFamily: fonts.semibold, fontSize: 13.5, color: c.textSecondary },
    desc: { marginTop: 6, maxWidth: 520, fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 21, color: c.textSecondary, textAlign: 'center' },
    stats: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 14,
      paddingVertical: 12,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: c.isDark ? 'rgba(255,255,255,0.08)' : c.accentBorder,
      backgroundColor: c.isDark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.6)',
    },
    stat: { flex: 1, alignItems: 'center', gap: 2 },
    statTop: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    statVal: { fontFamily: fonts.bold, fontSize: 16, color: c.text },
    statLbl: { fontFamily: fonts.regular, fontSize: 11.5, color: c.textSecondary },
    statDiv: { width: 1, height: 28, backgroundColor: c.isDark ? 'rgba(255,255,255,0.1)' : c.accentBorder },
    verified: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 10 },
    verifiedText: { fontFamily: fonts.semibold, fontSize: 12, color: c.accentText },
    svc: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 14, marginBottom: 12 },
    svcOn: {
      borderWidth: 1.5,
      borderColor: c.accent,
      backgroundColor: c.isDark ? 'rgba(255,255,255,0.1)' : Platform.OS === 'android' ? '#FFFFFF' : 'rgba(255,255,255,0.8)',
      shadowColor: c.accent,
      shadowOpacity: c.isDark ? 0.35 : 0.18,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 6 },
    },
    tile: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    svcName: { fontFamily: fonts.bold, fontSize: 15, color: c.text },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
    svcMeta: { fontFamily: fonts.regular, fontSize: 12, color: c.textSecondary },
    dot: { width: 3, height: 3, borderRadius: 2, backgroundColor: c.iconMuted, marginHorizontal: 3, marginTop: 3 },
    price: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: c.accentSoft },
    priceOn: { borderWidth: 1, borderColor: c.accentBorder },
    priceText: { fontFamily: fonts.bold, fontSize: 14, color: c.accentText },
    info: { marginTop: 14, paddingHorizontal: 14, paddingVertical: 4 },
    infoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12 },
    infoSep: { borderBottomWidth: 1, borderBottomColor: c.isDark ? 'rgba(255,255,255,0.08)' : c.accentBorder },
    infoIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accentSoft },
    infoLbl: { fontFamily: fonts.semibold, fontSize: 12, color: c.textSecondary, marginBottom: 2 },
    infoVal: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 22, color: c.text },
    infoStrong: { fontFamily: fonts.bold, color: c.accentText },
    infoHint: { fontFamily: fonts.regular, fontSize: 11.5, color: c.textSecondary, marginTop: 2 },
    mapBtn: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5, marginTop: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: c.accentSoft },
    mapText: { fontFamily: fonts.semibold, fontSize: 12.5, color: c.accentText },
  });
