import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ComponentProps, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addressDetails, areaLabel, kindOf, labelText } from '@/components/AddressesSheet';
import { CouponField, couponErrText } from '@/components/coupons/CouponField';
import { GlowBg } from '@/components/home/GlowBg';
import { kmText } from '@/components/ui/ProviderRow';
import { usePullRefresh } from '@/components/ui/Refresh';
import { Skeleton, SkeletonText } from '@/components/ui/Skeleton';
import { isRTL, lang, tr } from '@/i18n';
import { Address, Area, getAreas, getMyAddresses, invalidateAddresses, peekAreas } from '@/lib/api';
import { acceptOffer, closePost, createPost, getMyPosts, MyPost, peekMyPosts, PostOffer, postError, removePostImages, signPostImages, uploadPostImage } from '@/lib/posts';
import { useOnPush } from '@/lib/push';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts, Palette, rgba } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
type PickedImg = { uri: string; width?: number; height?: number };
type Draft = { body: string; addressId: string | null; images: PickedImg[] };

const MAX_BODY = 1000;
const MAX_IMAGES = 4;
const EMPTY_DRAFT: Draft = { body: '', addressId: null, images: [] };

const WEB_GLASS =
  Platform.OS === 'web'
    ? ({ backdropFilter: 'blur(14px) saturate(160%)', WebkitBackdropFilter: 'blur(14px) saturate(160%)', transition: 'border-color .2s ease, box-shadow .2s ease' } as any)
    : null;
const WEB_FROST = Platform.OS === 'web' ? ({ backdropFilter: 'blur(18px) saturate(170%)', WebkitBackdropFilter: 'blur(18px) saturate(170%)' } as any) : null;
const SHEET_FROST = Platform.OS === 'web' ? ({ backdropFilter: 'blur(16px) saturate(160%)', WebkitBackdropFilter: 'blur(16px) saturate(160%)' } as any) : null;
const SHEET_DIM = Platform.OS === 'web' ? ({ backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' } as any) : null;
// اتجاه النوافذ (الـ Modal برّه شجرة الصفحة): على الويب writingDirection
const dirStyle = () => (Platform.OS === 'web' ? { writingDirection: isRTL ? 'rtl' : 'ltr' } : { direction: isRTL ? 'rtl' : 'ltr' }) as object;

const EGP = () => tr('ج.م', 'EGP');
const areaOf = (p: MyPost) => (lang === 'ar' ? p.area_ar : p.area_en) ?? p.area_ar ?? '';

// "فاضل 31 ساعة" — أو null لو الوقت خلص
function timeLeft(expiresAt: string): string | null {
  const ms = Date.parse(expiresAt) - Date.now();
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3_600_000);
  if (h >= 1) return tr(`فاضل ${h} ساعة`, `${h}h left`);
  const m = Math.max(1, Math.ceil(ms / 60_000));
  return tr(`فاضل ${m} دقيقة`, `${m} min left`);
}

const STATUS: Record<string, { ar: string; en: string; color: string; icon: IconName }> = {
  expired: { ar: 'منتهي', en: 'Expired', color: '#64748B', icon: 'hourglass-outline' },
  accepted: { ar: 'اتقبل', en: 'Accepted', color: '#16A34A', icon: 'checkmark-done-outline' },
  closed: { ar: 'مقفول', en: 'Closed', color: '#64748B', icon: 'lock-closed-outline' },
};

function useStyles() {
  const { c } = useTheme();
  return { c, styles: useMemo(() => makeStyles(c), [c]) };
}

function StatusChip({ p }: { p: MyPost }) {
  const { c, styles } = useStyles();
  const left = p.status === 'open' ? timeLeft(p.expires_at) : null;
  const st = left ? { ar: left, en: left, color: c.accentText, icon: 'time-outline' as IconName } : STATUS[p.status] ?? STATUS.expired;
  return (
    <View style={[styles.badge, { backgroundColor: rgba(st.color, 0.1) }]}>
      <Ionicons name={st.icon} size={12} color={st.color} />
      <Text style={[styles.badgeText, { color: st.color }]} numberOfLines={1}>
        {left ?? tr(st.ar, st.en)}
      </Text>
    </View>
  );
}

function Photo({ uri, size, radius = 12 }: { uri?: string; size: number; radius?: number }) {
  const { c, styles } = useStyles();
  return (
    <View style={[styles.photo, { width: size, height: size, borderRadius: radius }]}>
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={0} /> : <Ionicons name="image-outline" size={size * 0.36} color={c.iconMuted} />}
    </View>
  );
}

// ===== كارت المنشور =====
function PostCard({ p, urls, onOpen }: { p: MyPost; urls: Record<string, string>; onOpen: () => void }) {
  const { c, styles } = useStyles();
  const [hover, setHover] = useState(false);
  const sheen = c.isDark ? (['rgba(255,255,255,0.08)', 'rgba(255,255,255,0)'] as const) : (['rgba(255,255,255,0.7)', 'rgba(255,255,255,0)'] as const);
  const n = p.offers.length;
  const hot = p.status === 'open' && p.offers.some((o) => o.status === 'pending');
  const best = p.offers.filter((o) => o.status === 'pending').reduce<number | null>((m, o) => (m == null || o.price < m ? o.price : m), null);
  const area = areaOf(p);

  return (
    <Pressable
      onPress={onOpen}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.card, WEB_GLASS, hover && styles.cardHover, hot && styles.cardHot, pressed && { opacity: 0.9 }]}
    >
      {Platform.OS === 'ios' ? <BlurView intensity={28} tint={c.isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} /> : null}
      <LinearGradient colors={sheen} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.cardSheen} />
      <View style={styles.topRow}>
        <View style={styles.numPill}>
          <Text style={styles.numText}>#{p.post_number}</Text>
        </View>
        <View style={{ flex: 1 }} />
        <StatusChip p={p} />
      </View>
      <Text style={styles.body} numberOfLines={3}>{p.body}</Text>
      {p.images.length ? (
        <View style={styles.thumbs}>
          {p.images.map((img) => (
            <Photo key={img} uri={urls[img]} size={58} />
          ))}
        </View>
      ) : null}
      <View style={styles.foot}>
        {area ? (
          <View style={styles.meta}>
            <Ionicons name="location-outline" size={14} color={c.iconMuted} />
            <Text style={styles.metaText} numberOfLines={1}>{area}</Text>
          </View>
        ) : null}
        <View style={{ flex: 1 }} />
        <View style={[styles.offersPill, n > 0 && styles.offersPillOn]}>
          <Ionicons name="pricetags-outline" size={13} color={n > 0 ? '#FFFFFF' : c.accentText} />
          <Text style={[styles.offersText, n > 0 && { color: '#FFFFFF' }]}>
            {n === 0 ? tr('مفيش عروض لسه', 'No offers yet') : tr(`${n} ${n === 1 ? 'عرض' : 'عروض'}`, `${n} offer${n === 1 ? '' : 's'}`)}
            {best != null ? tr(` · من ${best} ${EGP()}`, ` · from ${best} ${EGP()}`) : ''}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

function PostCardSkeleton() {
  const { c, styles } = useStyles();
  const sheen = c.isDark ? (['rgba(255,255,255,0.08)', 'rgba(255,255,255,0)'] as const) : (['rgba(255,255,255,0.7)', 'rgba(255,255,255,0)'] as const);
  return (
    <View style={[styles.card, WEB_GLASS]}>
      {Platform.OS === 'ios' ? <BlurView intensity={28} tint={c.isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} /> : null}
      <LinearGradient colors={sheen} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.cardSheen} />
      <View style={styles.topRow}>
        <Skeleton width={52} height={20} radius={999} />
        <View style={{ flex: 1 }} />
        <Skeleton width={86} height={24} radius={999} />
      </View>
      <View style={{ marginTop: 10, gap: 2 }}>
        <SkeletonText style={styles.body} width="95%" />
        <SkeletonText style={styles.body} width="70%" />
      </View>
      <View style={styles.thumbs}>
        {[0, 1].map((i) => (
          <Skeleton key={i} width={58} height={58} radius={12} />
        ))}
      </View>
      <View style={styles.foot}>
        <SkeletonText style={styles.metaText} width={80} />
        <View style={{ flex: 1 }} />
        <Skeleton width={110} height={26} radius={999} />
      </View>
    </View>
  );
}

// ===== شكل النافذة الزجاجية المشترك (نفس OrderSheet) =====
function GlassSheet({ title, icon, onClose, children, footer }: { title: string; icon: IconName; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const { c, styles } = useStyles();
  const [anim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(anim, { toValue: 1, duration: 100, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [anim]);
  // زجاج: شفاف على الويب و iOS، شبه مصمت على أندرويد (من غير elevation)
  const sheetBg = c.isDark
    ? Platform.OS === 'android' ? 'rgba(21,26,36,0.97)' : 'rgba(21,26,36,0.78)'
    : Platform.OS === 'android' ? 'rgba(255,255,255,0.97)' : 'rgba(255,255,255,0.78)';
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView style={[{ flex: 1 }, dirStyle()]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={[StyleSheet.absoluteFill, styles.backdrop, SHEET_DIM]} onPress={onClose} accessibilityLabel={tr('إغلاق', 'Close')} />
        <View style={styles.wrap}>
          <Animated.View
            style={[
              styles.sheet,
              SHEET_FROST,
              {
                backgroundColor: sheetBg,
                borderColor: c.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.9)',
                shadowColor: c.accent,
                transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }, { scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }],
              },
            ]}
          >
            {Platform.OS === 'ios' ? <BlurView intensity={40} tint={c.isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} /> : null}
            <View style={SG.band}>
              <LinearGradient colors={c.gradient} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={[StyleSheet.absoluteFill, { opacity: Platform.OS === 'android' ? 0.95 : 0.85 }]} />
              <View style={SG.glow} />
              <View style={SG.glow2} />
              <LinearGradient colors={['rgba(255,255,255,0.22)', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={SG.sheen} />
              <View style={SG.bandRow}>
                <View style={SG.ring}>
                  <Ionicons name={icon} size={22} color={c.accent} />
                </View>
                <Text style={SG.title} numberOfLines={1}>{title}</Text>
                <Pressable onPress={onClose} hitSlop={10} style={SG.close} accessibilityLabel={tr('إغلاق', 'Close')}>
                  <Ionicons name="close" size={20} color="#FFFFFF" />
                </Pressable>
              </View>
            </View>
            <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled" bounces={false}>
              {children}
            </ScrollView>
            {footer ? <View style={styles.sheetFoot}>{footer}</View> : null}
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ===== كارت عرض المغسلة جوه المنشور =====
function OfferRow({ o, canAccept, confirming, busy, onAsk, onCancel, onConfirm }: { o: PostOffer; canAccept: boolean; confirming: boolean; busy: boolean; onAsk: () => void; onCancel: () => void; onConfirm: () => void }) {
  const { c, styles } = useStyles();
  const initial = (o.name || '؟').trim().charAt(0);
  const won = o.status === 'accepted';
  return (
    <View style={[styles.offer, won && styles.offerWon]}>
      <View style={styles.offerTop}>
        <View style={styles.logo}>
          {o.logo ? (
            <Image source={{ uri: o.logo }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, styles.center]}>
              <Text style={styles.logoText}>{initial}</Text>
            </LinearGradient>
          )}
        </View>
        <View style={{ flex: 1, alignItems: 'flex-start' }}>
          <Text style={styles.offerName} numberOfLines={1}>{o.name}</Text>
          <View style={styles.offerMeta}>
            <Ionicons name="star" size={12} color="#F59E0B" />
            <Text style={styles.metaText}>
              {o.rating_count ? `${(o.rating ?? 0).toFixed(1)} (${o.rating_count})` : tr('جديدة', 'New')}
            </Text>
            {o.km != null ? (
              <>
                <Text style={styles.metaText}>·</Text>
                <Ionicons name="navigate-outline" size={12} color={c.iconMuted} />
                <Text style={styles.metaText}>{kmText(o.km)}</Text>
              </>
            ) : null}
          </View>
        </View>
        <Text style={styles.offerPrice}>
          {o.price} {EGP()}
        </Text>
      </View>
      {o.note ? <Text style={styles.offerNote}>«{o.note}»</Text> : null}
      {won ? (
        <View style={[styles.badge, { alignSelf: 'flex-start', backgroundColor: 'rgba(22,163,74,0.12)' }]}>
          <Ionicons name="checkmark-circle" size={13} color="#16A34A" />
          <Text style={[styles.badgeText, { color: '#16A34A' }]}>{tr('العرض اللي اخترته', 'Your chosen offer')}</Text>
        </View>
      ) : o.status === 'rejected' ? (
        <Text style={styles.metaText}>{tr('اترفض', 'Declined')}</Text>
      ) : null}
      {canAccept && o.status === 'pending' ? (
        confirming ? (
          <View style={{ gap: 8 }}>
            <Text style={styles.warn}>{tr('متأكد؟ باقي العروض هتترفض', 'Sure? All other offers will be declined')}</Text>
            <View style={styles.btns}>
              <Pressable style={[styles.qBtn, styles.qGhost]} onPress={onCancel} disabled={busy}>
                <Text style={styles.qGhostText}>{tr('رجوع', 'Back')}</Text>
              </Pressable>
              <Pressable style={styles.qWrap} onPress={onConfirm} disabled={busy}>
                <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.qBtn}>
                  {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.qText}>{tr('أيوه، اقبل', 'Yes, accept')}</Text>}
                </LinearGradient>
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable style={styles.qWrapFull} onPress={onAsk} disabled={busy} accessibilityRole="button">
            <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.qBtn}>
              <Text style={styles.qText}>{tr('اقبل العرض', 'Accept offer')}</Text>
            </LinearGradient>
          </Pressable>
        )
      ) : null}
    </View>
  );
}

// ===== نافذة المنشور + العروض =====
function PostSheet({ p, urls, onClose, onChanged, onAccepted }: { p: MyPost; urls: Record<string, string>; onClose: () => void; onChanged: () => void; onAccepted: (bookingId: string) => void }) {
  const { c, styles } = useStyles();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [closing, setClosing] = useState(false);
  const [couponId, setCouponId] = useState<string | null>(null);
  const open = p.status === 'open';
  const left = open ? timeLeft(p.expires_at) : null;
  const offers = [...p.offers].sort((a, b) => Number(b.status === 'accepted') - Number(a.status === 'accepted') || a.price - b.price);
  const area = areaOf(p);

  const accept = async (o: PostOffer) => {
    setErr('');
    setBusy(true);
    try {
      const bid = await acceptOffer(o.id, couponId);
      onAccepted(bid);
    } catch (e) {
      const msg = (e as { message?: string } | null)?.message ?? '';
      setErr(msg.includes('COUPON') ? couponErrText(msg) : postError(e));
      setConfirmId(null);
      onChanged();
    } finally {
      setBusy(false);
    }
  };
  const close = async () => {
    setErr('');
    setBusy(true);
    try {
      await closePost(p.id);
      setClosing(false);
      onChanged();
    } catch (e) {
      setErr(postError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <GlassSheet title={tr(`منشور #${p.post_number}`, `Post #${p.post_number}`)} icon="chatbox-ellipses" onClose={onClose}>
      <View style={styles.badgeRow}>
        <StatusChip p={p} />
        {area ? (
          <View style={styles.meta}>
            <Ionicons name="location-outline" size={14} color={c.iconMuted} />
            <Text style={styles.metaText} numberOfLines={1}>{area}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.details}>
        <Text style={styles.fullBody}>{p.body}</Text>
        {p.images.length ? (
          <View style={styles.thumbs}>
            {p.images.map((img) => (
              <Photo key={img} uri={urls[img]} size={74} radius={14} />
            ))}
          </View>
        ) : null}
      </View>

      <Text style={styles.secTitle}>
        {tr('العروض', 'Offers')} · {offers.length}
      </Text>
      {offers.length === 0 ? (
        <View style={[styles.details, styles.center, { paddingVertical: 20 }]}>
          <Ionicons name={open ? 'hourglass-outline' : 'pricetags-outline'} size={24} color={c.accentText} />
          <Text style={[styles.metaText, { textAlign: 'center' }]}>
            {open ? tr('المغاسل بتشوف منشورك دلوقتي، أول عرض هيوصلك إشعار', 'Laundries are seeing your post — you’ll be notified of the first offer') : tr('مجاش عروض على المنشور ده', 'No offers on this post')}
          </Text>
        </View>
      ) : (
        offers.map((o) => (
          <OfferRow
            key={o.id}
            o={o}
            canAccept={open && !!left}
            confirming={confirmId === o.id}
            busy={busy}
            onAsk={() => {
              setErr('');
              setConfirmId(o.id);
            }}
            onCancel={() => setConfirmId(null)}
            onConfirm={() => void accept(o)}
          />
        ))
      )}

      {open && left && offers.some((o) => o.status === 'pending') ? (
        <CouponField value={couponId} price={offers.find((o) => o.id === confirmId)?.price ?? null} onApplied={(id) => setCouponId(id)} />
      ) : null}

      {err ? <Text style={styles.warn}>{err}</Text> : null}

      {p.status === 'accepted' && p.booking_id ? (
        <Pressable style={styles.qWrapFull} onPress={() => onAccepted(p.booking_id!)} accessibilityRole="button">
          <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.qBtn, styles.row]}>
            <Ionicons name="receipt-outline" size={18} color="#FFFFFF" />
            <Text style={styles.qText}>{tr('افتح الطلب', 'Open the order')}</Text>
          </LinearGradient>
        </Pressable>
      ) : null}

      {open && !closing ? (
        <Pressable onPress={() => setClosing(true)} style={styles.dangerLink} accessibilityRole="button" disabled={busy}>
          <Ionicons name="lock-closed-outline" size={17} color={c.dangerText} />
          <Text style={styles.dangerLinkText}>{tr('اقفل المنشور', 'Close post')}</Text>
        </Pressable>
      ) : null}
      {open && closing ? (
        <View style={styles.dangerBox}>
          <Text style={styles.warn}>{tr('متأكد؟ المغاسل مش هتقدر تبعت عروض تاني وكل العروض هتترفض', 'Sure? Laundries can’t send offers anymore and all offers will be declined')}</Text>
          <View style={styles.btns}>
            <Pressable style={[styles.qBtn, styles.qGhost]} onPress={() => setClosing(false)} disabled={busy}>
              <Text style={styles.qGhostText}>{tr('رجوع', 'Back')}</Text>
            </Pressable>
            <Pressable style={[styles.qBtn, { backgroundColor: c.dangerText }]} onPress={() => void close()} disabled={busy}>
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.qText}>{tr('اقفله', 'Close it')}</Text>}
            </Pressable>
          </View>
        </View>
      ) : null}
    </GlassSheet>
  );
}

// ===== نافذة منشور جديد =====
function ComposeSheet({
  uid,
  draft,
  setDraft,
  onClose,
  onAddAddress,
  onPosted,
}: {
  uid: string;
  draft: Draft;
  setDraft: (f: (d: Draft) => Draft) => void;
  onClose: () => void;
  onAddAddress: () => void;
  onPosted: (id: string) => void;
}) {
  const { c, styles } = useStyles();
  const [addrs, setAddrs] = useState<Address[] | null>(null);
  const [areas, setAreas] = useState<Area[]>(() => peekAreas() ?? []);
  const [focused, setFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!uid) return;
    getMyAddresses(uid)
      .then((l) => {
        setAddrs(l);
        // العنوان الافتراضي: أول عنوان (لو مفيش واحد مختار أو اتمسح)
        setDraft((d) => (l.length && !l.some((a) => a.id === d.addressId) ? { ...d, addressId: l[0].id } : d));
      })
      .catch(() => setAddrs([]));
    getAreas()
      .then(setAreas)
      .catch(() => {});
  }, [uid, setDraft]);

  const pickImages = async () => {
    setErr('');
    const room = MAX_IMAGES - draft.images.length;
    if (room <= 0) return;
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: room > 1, selectionLimit: room, quality: 1 });
      if (res.canceled) return;
      const picked = res.assets.slice(0, room).map((a) => ({ uri: a.uri, width: a.width, height: a.height }));
      setDraft((d) => ({ ...d, images: [...d.images, ...picked].slice(0, MAX_IMAGES) }));
    } catch {
      setErr(tr('مقدرناش نفتح الصور', 'Couldn’t open your photos'));
    }
  };

  const publish = async () => {
    setErr('');
    const body = draft.body.trim();
    if (body.length < 5) return setErr(tr('اكتب تفاصيل أكتر عن طلبك', 'Describe your request a bit more'));
    if (!draft.addressId) return setErr(tr('اختار عنوان', 'Pick an address'));
    setBusy(true);
    const uploaded: string[] = [];
    try {
      for (let i = 0; i < draft.images.length; i++) uploaded.push(await uploadPostImage(uid, draft.images[i], i + 1));
      const id = await createPost(body, draft.addressId, uploaded);
      onPosted(id);
    } catch (e) {
      void removePostImages(uploaded);
      setErr(postError(e));
    } finally {
      setBusy(false);
    }
  };

  const align = isRTL ? 'right' : 'left';
  const len = draft.body.trim().length;

  return (
    <GlassSheet
      title={tr('منشور جديد', 'New post')}
      icon="create"
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          {err ? <Text style={[styles.warn, { textAlign: 'center' }]}>{err}</Text> : null}
          <Pressable onPress={() => void publish()} disabled={busy} accessibilityRole="button" style={({ pressed }) => [pressed && { opacity: 0.9 }]}>
            <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.pubBtn, styles.row]}>
              {busy ? (
                <>
                  <ActivityIndicator color="#FFFFFF" />
                  <Text style={styles.qText}>{draft.images.length ? tr('بنرفع الصور…', 'Uploading photos…') : tr('بننشر…', 'Publishing…')}</Text>
                </>
              ) : (
                <>
                  <Ionicons name="paper-plane" size={18} color="#FFFFFF" />
                  <Text style={styles.qText}>{tr('انشر', 'Publish')}</Text>
                </>
              )}
            </LinearGradient>
          </Pressable>
        </>
      }
    >
      <Text style={styles.hint}>{tr('اكتب محتاج إيه، والمغاسل المعتمدة هتبعتلك عروض أسعار خلال 48 ساعة. بياناتك مش بتظهر غير للمغسلة اللي تختارها.', 'Describe what you need and approved laundries will send price offers within 48 hours. Your details are only shown to the laundry you choose.')}</Text>

      <View>
        <TextInput
          value={draft.body}
          onChangeText={(t) => setDraft((d) => ({ ...d, body: t }))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={tr('مثلاً: 3 سجاد، 2 مقاس 2×3 وواحدة 3×4، محتاج غسيل وتجفيف', 'e.g. 3 carpets, two 2×3 and one 3×4, need washing and drying')}
          placeholderTextColor={c.iconMuted}
          maxLength={MAX_BODY}
          multiline
          editable={!busy}
          style={[styles.input, { textAlign: align }]}
        />
        {/* حلقة التركيز طبقة فوق (من غير ما نغيّر ستايل الأب) */}
        <View style={[styles.ring, { opacity: focused ? 1 : 0 }]} />
      </View>
      <Text style={[styles.counter, { textAlign: isRTL ? 'left' : 'right' }, len > 0 && len < 5 && { color: c.dangerText }]}>
        {draft.body.length}/{MAX_BODY}
      </Text>

      <Text style={styles.secTitle}>{tr('العنوان', 'Address')}</Text>
      {addrs === null ? (
        <Skeleton height={58} radius={16} />
      ) : addrs.length === 0 ? (
        <Pressable onPress={onAddAddress} style={styles.addAddr} accessibilityRole="button">
          <Ionicons name="add-circle-outline" size={20} color={c.accentText} />
          <Text style={styles.addAddrText}>{tr('ضيف عنوان', 'Add an address')}</Text>
        </Pressable>
      ) : (
        <View style={{ gap: 8 }}>
          {addrs.map((a) => {
            const on = draft.addressId === a.id;
            const d = addressDetails(a);
            const ar = areaLabel(areas, a.area_id);
            return (
              <Pressable key={a.id} onPress={() => setDraft((x) => ({ ...x, addressId: a.id }))} accessibilityRole="radio" accessibilityState={{ selected: on }} style={[styles.addr, on && styles.addrOn]}>
                <View style={styles.addrIcon}>
                  <Ionicons name={kindOf(a.label)?.icon ?? 'location-outline'} size={18} color={c.accentText} />
                </View>
                <View style={{ flex: 1, alignItems: 'flex-start' }}>
                  <Text style={styles.addrTitle}>
                    {labelText(a.label)}
                    {ar ? ` · ${ar}` : ''}
                  </Text>
                  {d ? <Text style={styles.metaText} numberOfLines={1}>{d}</Text> : null}
                </View>
                <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? c.accent : c.iconMuted} />
              </Pressable>
            );
          })}
          <Pressable onPress={onAddAddress} style={styles.addLink} accessibilityRole="button" hitSlop={6}>
            <Ionicons name="add" size={16} color={c.accentText} />
            <Text style={styles.addLinkText}>{tr('عنوان جديد', 'New address')}</Text>
          </Pressable>
        </View>
      )}

      <Text style={styles.secTitle}>
        {tr('صور (اختياري)', 'Photos (optional)')} · {draft.images.length}/{MAX_IMAGES}
      </Text>
      <View style={styles.thumbs}>
        {draft.images.map((img, i) => (
          <View key={img.uri + i}>
            <Photo uri={img.uri} size={70} radius={14} />
            {!busy ? (
              <Pressable onPress={() => setDraft((d) => ({ ...d, images: d.images.filter((_, j) => j !== i) }))} hitSlop={8} style={styles.rm} accessibilityLabel={tr('شيل الصورة', 'Remove photo')}>
                <Ionicons name="close" size={14} color="#FFFFFF" />
              </Pressable>
            ) : null}
          </View>
        ))}
        {draft.images.length < MAX_IMAGES && !busy ? (
          <Pressable onPress={() => void pickImages()} style={styles.addPhoto} accessibilityRole="button" accessibilityLabel={tr('ضيف صور', 'Add photos')}>
            <Ionicons name="camera-outline" size={24} color={c.accentText} />
          </Pressable>
        ) : null}
      </View>
    </GlassSheet>
  );
}

// بنرجع من صفحة إضافة العنوان → نفتح نافذة المنشور تاني بنفس الكلام
let reopenCompose = false;

export default function Posts() {
  const { c, styles } = useStyles();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const uid = session?.user.id ?? '';
  const [list, setList] = useState<MyPost[] | null>(() => (uid ? peekMyPosts(uid) : null));
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [draft, setDraftState] = useState<Draft>(EMPTY_DRAFT);
  const setDraft = useCallback((f: (d: Draft) => Draft) => setDraftState(f), []);
  const [headH, setHeadH] = useState(170);

  const load = useCallback(
    (force = false) => {
      if (!uid) return Promise.resolve();
      return getMyPosts(uid, force)
        .then(setList)
        .catch(() => setList((l) => l ?? []));
    },
    [uid],
  );
  useFocusEffect(
    useCallback(() => {
      load();
      if (reopenCompose) {
        reopenCompose = false;
        invalidateAddresses(uid);
        setComposing(true);
      }
    }, [load, uid]),
  );
  useOnPush(useCallback(() => void load(true), [load]));
  const refreshControl = usePullRefresh(() => load(true), headH);

  // روابط الصور الموقّعة لكل المنشورات مرة واحدة
  useEffect(() => {
    const paths = (list ?? []).flatMap((p) => p.images);
    if (!paths.length) return;
    let alive = true;
    void signPostImages(paths).then((m) => {
      if (alive) setUrls((u) => ({ ...u, ...m }));
    });
    return () => {
      alive = false;
    };
  }, [list]);

  // جاي من إشعار (?open=<رقم المنشور>) → افتح المنشور ده
  const { open: openParam } = useLocalSearchParams<{ open?: string }>();
  const tried = useRef<string | null>(null);
  useEffect(() => {
    if (!openParam || !list) return;
    if (list.some((p) => p.id === openParam)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- open the post from ?open= once the list is loaded
      setOpenId(openParam);
      router.setParams({ open: undefined });
      return;
    }
    if (tried.current !== openParam) {
      tried.current = openParam;
      load(true);
      return;
    }
    router.setParams({ open: undefined });
  }, [openParam, list, load]);

  // اتقبل عرض → الطلب بقى في "طلباتي": نروح هناك ونفتحه (من تاب لتاب، مش من صفحة stack)
  const goOrder = (bookingId: string) => {
    setOpenId(null);
    router.navigate({ pathname: '/orders', params: { open: bookingId } } as never);
  };

  const addAddress = () => {
    setComposing(false);
    reopenCompose = true;
    router.push('/addresses' as never);
  };

  const all = list ?? [];
  const openCount = all.filter((p) => p.status === 'open').length;
  const open = all.find((p) => p.id === openId) ?? null;
  const newPost = () => setComposing(true);

  return (
    <View style={styles.page}>
      <GlowBg />
      <ScrollView
        refreshControl={refreshControl}
        style={StyleSheet.absoluteFill}
        contentContainerStyle={[styles.listContent, { paddingTop: headH + 14, paddingBottom: Math.max(insets.bottom, 12) + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.list}>
          {list === null ? [0, 1, 2].map((i) => <PostCardSkeleton key={i} />) : null}
          {list !== null && all.length === 0 ? (
            <View style={styles.emptyWrap}>
              <View style={styles.emptyIcon}>
                <Ionicons name="megaphone-outline" size={30} color={c.accentText} />
              </View>
              <Text style={styles.emptyTitle}>{tr('مفيش منشورات لسه', 'No posts yet')}</Text>
              <Text style={styles.emptySub}>
                {tr('عندك سجاد محتاج غسيل؟ اكتب عدده ومقاساته وصوّره، والمغاسل تبعتلك عروض أسعار وانت تختار الأنسب.', 'Carpets need a wash? Write how many and their sizes, add photos, and laundries will send you offers to choose from.')}
              </Text>
              <Pressable onPress={newPost} accessibilityRole="button" style={({ pressed }) => [{ marginTop: 6 }, pressed && { opacity: 0.9 }]}>
                <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.emptyBtn, styles.row]}>
                  <Ionicons name="add" size={20} color="#FFFFFF" />
                  <Text style={styles.qText}>{tr('منشور جديد', 'New post')}</Text>
                </LinearGradient>
              </Pressable>
            </View>
          ) : null}
          {all.map((p) => (
            <PostCard key={p.id} p={p} urls={urls} onOpen={() => setOpenId(p.id)} />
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
              <Text style={styles.hTitle}>{tr('المنشورات', 'Posts')}</Text>
              <Text style={styles.hSub}>{tr('انشر طلبك والمغاسل تبعتلك عروض', 'Post your request and laundries send you offers')}</Text>
            </View>
            {list && openCount ? (
              <View style={styles.countPill}>
                <Text style={styles.countText}>{tr(`${openCount} مفتوح`, `${openCount} open`)}</Text>
              </View>
            ) : null}
          </View>
          <Pressable onPress={newPost} accessibilityRole="button" style={({ pressed }) => [styles.newBtn, pressed && { opacity: 0.9 }]}>
            <Ionicons name="add-circle" size={20} color={c.accent} />
            <Text style={styles.newBtnText}>{tr('منشور جديد', 'New post')}</Text>
          </Pressable>
        </View>
      </View>

      {open ? <PostSheet p={open} urls={urls} onClose={() => setOpenId(null)} onChanged={() => void load(true)} onAccepted={goOrder} /> : null}
      {composing ? (
        <ComposeSheet
          uid={uid}
          draft={draft}
          setDraft={setDraft}
          onClose={() => setComposing(false)}
          onAddAddress={addAddress}
          onPosted={(id) => {
            setComposing(false);
            setDraftState(EMPTY_DRAFT);
            void load(true).then(() => setOpenId(id));
          }}
        />
      ) : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    page: { flex: 1 },
    list: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 12 },
    header: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 20, paddingBottom: 16, zIndex: 1, overflow: 'hidden', borderWidth: 1, borderTopWidth: 0, borderColor: 'rgba(255,255,255,0.28)', borderBottomLeftRadius: 30, borderBottomRightRadius: 30 },
    sheen: { position: 'absolute', top: 0, left: 0, right: 0, height: '65%', pointerEvents: 'none' },
    glow: { position: 'absolute', width: 260, height: 260, borderRadius: 130, top: -120, left: -80, backgroundColor: 'rgba(255,255,255,0.10)', pointerEvents: 'none' },
    glow2: { position: 'absolute', width: 180, height: 180, borderRadius: 90, bottom: -90, right: -50, backgroundColor: 'rgba(255,255,255,0.07)', pointerEvents: 'none' },
    headInner: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 14 },
    headRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    hTitle: { fontFamily: fonts.bold, fontSize: 24, color: '#FFFFFF' },
    hSub: { fontFamily: fonts.regular, fontSize: 13, color: 'rgba(255,255,255,0.85)', marginTop: 2 },
    countPill: { paddingHorizontal: 11, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.18)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' },
    countText: { fontFamily: fonts.bold, fontSize: 13, color: '#FFFFFF' },
    newBtn: { height: 42, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#FFFFFF' },
    newBtnText: { fontFamily: fonts.bold, fontSize: 14.5, color: c.accent },
    listContent: { paddingHorizontal: 16 },
    center: { alignItems: 'center', justifyContent: 'center', gap: 8 },
    row: { flexDirection: 'row', gap: 8 },

    card: {
      padding: 13,
      borderRadius: 22,
      overflow: 'hidden',
      backgroundColor: c.isDark ? 'rgba(30,36,52,0.55)' : Platform.OS === 'android' ? 'rgba(255,255,255,0.86)' : 'rgba(255,255,255,0.5)',
      borderWidth: 1,
      borderColor: c.isDark ? 'rgba(255,255,255,0.12)' : Platform.OS === 'android' ? c.accentBorder : 'rgba(255,255,255,0.9)',
    },
    cardHover: { borderColor: rgba(c.accent, 0.45) },
    cardHot: { borderWidth: 1.5, borderColor: c.accent },
    cardSheen: { position: 'absolute', top: 0, left: 0, right: 0, height: '55%', pointerEvents: 'none' },
    topRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    body: { fontFamily: fonts.semibold, fontSize: 14.5, lineHeight: 22, color: c.text, marginTop: 10, textAlign: isRTL ? 'right' : 'left' },
    thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
    photo: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: c.fieldBg, borderWidth: 1, borderColor: c.fieldBorder },
    badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, maxWidth: 170 },
    badgeText: { fontFamily: fonts.semibold, fontSize: 11 },
    numPill: { paddingHorizontal: 10, paddingVertical: 2, borderRadius: 999, backgroundColor: c.accentSoft },
    numText: { fontFamily: fonts.bold, fontSize: 12, color: c.accentText, letterSpacing: 0.5 },
    foot: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: c.accentBorder },
    meta: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
    metaText: { fontFamily: fonts.regular, fontSize: 12.5, color: c.textSecondary },
    offersPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: c.accentSoft },
    offersPillOn: { backgroundColor: c.accent },
    offersText: { fontFamily: fonts.bold, fontSize: 12, color: c.accentText },

    // النافذة
    backdrop: { backgroundColor: 'rgba(5,15,35,0.5)' },
    wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, pointerEvents: 'box-none' },
    sheet: { width: '100%', maxWidth: 440, maxHeight: '88%', borderRadius: 24, borderWidth: 1.5, overflow: 'hidden', shadowOpacity: 0.3, shadowRadius: 24, shadowOffset: { width: 0, height: 10 } },
    sheetBody: { padding: 18, gap: 12 },
    sheetFoot: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 16, gap: 8, borderTopWidth: 1, borderTopColor: c.accentBorder },
    badgeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    details: { gap: 4, padding: 14, borderRadius: 16, backgroundColor: c.fieldBg, borderWidth: 1, borderColor: c.fieldBorder },
    fullBody: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 23, color: c.ink, textAlign: isRTL ? 'right' : 'left' },
    secTitle: { fontFamily: fonts.bold, fontSize: 14, color: c.text, marginTop: 4, textAlign: isRTL ? 'right' : 'left' },
    hint: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 19, color: c.textSecondary, textAlign: isRTL ? 'right' : 'left' },

    offer: { padding: 12, borderRadius: 16, gap: 10, borderWidth: 1, borderColor: c.accentBorder, backgroundColor: c.isDark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.7)' },
    offerWon: { borderWidth: 1.5, borderColor: '#16A34A', backgroundColor: 'rgba(22,163,74,0.07)' },
    offerTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    logo: { width: 44, height: 44, borderRadius: 14, overflow: 'hidden', backgroundColor: c.fieldBg },
    logoText: { fontFamily: fonts.bold, fontSize: 18, color: '#FFFFFF' },
    offerName: { fontFamily: fonts.bold, fontSize: 14.5, color: c.text },
    offerMeta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
    offerPrice: { fontFamily: fonts.bold, fontSize: 18, color: c.ink },
    offerNote: { fontFamily: fonts.regular, fontSize: 13, color: c.textSecondary, textAlign: isRTL ? 'right' : 'left' },

    warn: { fontFamily: fonts.semibold, fontSize: 13, color: c.dangerText, textAlign: isRTL ? 'right' : 'left' },
    btns: { flexDirection: 'row', gap: 10 },
    qWrap: { flex: 1 },
    qWrapFull: { alignSelf: 'stretch' },
    qBtn: { flex: 1, minHeight: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    qGhost: { backgroundColor: c.chipBg, borderWidth: 1, borderColor: c.chipBorder },
    qGhostText: { fontFamily: fonts.bold, fontSize: 14, color: c.ink },
    qText: { fontFamily: fonts.bold, fontSize: 14.5, color: '#FFFFFF' },
    pubBtn: { height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    dangerLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 44, borderRadius: 14, borderWidth: 1, borderColor: c.dangerBorder, backgroundColor: c.dangerBg },
    dangerLinkText: { fontFamily: fonts.bold, fontSize: 14, color: c.dangerText },
    dangerBox: { padding: 14, borderRadius: 16, backgroundColor: c.dangerBg, borderWidth: 1, borderColor: c.dangerBorder, gap: 10 },

    // نافذة منشور جديد
    input: {
      minHeight: 120,
      maxHeight: 220,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.accentBorder,
      backgroundColor: c.fieldBg,
      fontFamily: fonts.regular,
      fontSize: 14.5,
      lineHeight: 22,
      color: c.text,
      textAlignVertical: 'top',
      ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
    },
    ring: { position: 'absolute', top: -1, left: -1, right: -1, bottom: -1, borderRadius: 17, borderWidth: 2, borderColor: c.accent, pointerEvents: 'none' },
    counter: { fontFamily: fonts.regular, fontSize: 11.5, color: c.textSecondary, marginTop: -6 },
    addr: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 16, borderWidth: 1.5, borderColor: c.accentBorder, backgroundColor: c.isDark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.6)' },
    addrOn: { borderColor: c.accent, backgroundColor: c.accentSoft },
    addrIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accentSoft },
    addrTitle: { fontFamily: fonts.bold, fontSize: 14, color: c.ink },
    addAddr: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 54, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.accent, backgroundColor: c.accentSoft },
    addAddrText: { fontFamily: fonts.bold, fontSize: 14, color: c.accentText },
    addLink: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 2 },
    addLinkText: { fontFamily: fonts.semibold, fontSize: 13, color: c.accentText },
    addPhoto: { width: 70, height: 70, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.accent, backgroundColor: c.accentSoft },
    rm: { position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(11,27,63,0.85)' },

    emptyWrap: { alignItems: 'center', marginTop: 48, gap: 10, paddingHorizontal: 12 },
    emptyIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accentSoft, borderWidth: 1.5, borderColor: c.accentBorder },
    emptyTitle: { fontFamily: fonts.bold, fontSize: 17, color: c.text },
    emptySub: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 21, color: c.textSecondary, textAlign: 'center', maxWidth: 340 },
    emptyBtn: { height: 46, paddingHorizontal: 22, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  });

// ===== ستايل الشريط الزجاجي للنوافذ =====
const SG = StyleSheet.create({
  band: { paddingTop: 16, paddingBottom: 16, paddingHorizontal: 16, overflow: 'hidden', borderBottomLeftRadius: 22, borderBottomRightRadius: 22 },
  bandRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  ring: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.92)' },
  title: { flex: 1, fontFamily: fonts.bold, fontSize: 18, color: '#FFFFFF' },
  close: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)' },
  sheen: { position: 'absolute', top: 0, left: 0, right: 0, height: '65%', pointerEvents: 'none' },
  glow: { position: 'absolute', width: 220, height: 220, borderRadius: 110, top: -110, left: -70, backgroundColor: 'rgba(255,255,255,0.10)', pointerEvents: 'none' },
  glow2: { position: 'absolute', width: 160, height: 160, borderRadius: 80, bottom: -80, right: -40, backgroundColor: 'rgba(255,255,255,0.07)', pointerEvents: 'none' },
});
