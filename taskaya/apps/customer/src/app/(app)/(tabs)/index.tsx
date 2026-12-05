import { Avatar } from '@/components/EditProfileSheet';
import { Ionicons } from '@expo/vector-icons';
import { BellButton } from '@/components/ui/BellButton';
import { CatTiles } from '@/components/home/CatTiles';
import { GlowBg } from '@/components/home/GlowBg';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { ComponentProps, useCallback, useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProviderRow } from '@/components/ui/ProviderRow';
import { SearchField } from '@/components/ui/SearchField';
import { usePullRefresh } from '@/components/ui/Refresh';
import { ListSkeleton } from '@/components/ui/Skeleton';
import { lang, t, tr } from '@/i18n';
import { Category, getCategories, getCategoryPage, getLaundries, openFirst, peekLaundries, ProviderCard } from '@/lib/api';
import { normalizeAr } from '@/lib/arabic';
import { getMyCoords, locationState } from '@/lib/location';
import { checkCatalog, useCatalogVersion, wireCatalogChecks } from '@/lib/catalogVersion';
import { useMyProfile } from '@/lib/profile';
import { usePushSetup } from '@/lib/push';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts, Palette } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

function useEntrance(delay: number) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 420, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v, delay]);
  return {
    opacity: Platform.OS === 'android' ? 1 : v,
    transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }],
  };
}

// على الويب: الخدمات بتذوب على حافة المنطقة وهي خارجة
const WEB_FADE =
  Platform.OS === 'web'
    ? ({
        maskImage: 'linear-gradient(to bottom, transparent 0, #000 14px, #000 calc(100% - 18px), transparent 100%)',
        WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, #000 14px, #000 calc(100% - 18px), transparent 100%)',
      } as any)
    : null;

const catName = (c: Category) => (lang === 'ar' ? c.name_ar : c.name_en);
const catIcon = (c: Category): IconName => {
  const raw = ((c as { icon?: string | null }).icon || 'grid-outline').replace(/-outline$/, '');
  return `${raw}-outline` as IconName;
};

/**
 * الرئيسية: هيدر ملوّن + بحث عايم + كبسولات الأقسام (فلتر) + "الأعلى تقييمًا".
 * الجزء اللي فوق ثابت، والقايمة بس هي اللي بتتسحب.
 */
export default function Home() {
  const { c } = useTheme();
  const styles = useMemo(() => makeStyles(c), [c]);
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  usePushSetup(session?.user.id);
  const me = useMyProfile();
  const [cats, setCats] = useState<Category[]>([]);
  const [q, setQ] = useState('');
  const [hour] = useState(() => new Date().getHours());
  const [avHover, setAvHover] = useState(false);
  const [headH, setHeadH] = useState(200);
  const [catId, setCatId] = useState<string | null>(null);
  const [byCat, setByCat] = useState<Record<string, ProviderCard[]>>({});
  const [listW, setListW] = useState(0);
  // المغاسل: القريبة منك (حسب عنوانك) بالتقييم، وبعدها الباقي بالتقييم — جاية مترتبة من السيرفر
  const [laundries, setLaundries] = useState<ProviderCard[] | null>(() => peekLaundries());
  const [loadErr, setLoadErr] = useState(false);
  const headAnim = useEntrance(0);
  const bodyAnim = useEntrance(80);

  const ver = useCatalogVersion();
  useEffect(() => {
    getCategories().then(setCats);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset cache when catalog/session changes
    setByCat({});
    let alive = true;
    const plain = () =>
      getLaundries()
        .then((l) => {
          if (!alive) return;
          setLaundries((cur) => (cur && cur.some((x) => x.distance_km != null) && !l.some((x) => x.distance_km != null) ? cur : l));
          setLoadErr(false);
        })
        .catch(() => {
          if (alive) setLoadErr(true);
        });
    // إذن الموقع متاخد: طلب واحد بالموقع (بدل طلبين). غير كده: القايمة على طول، وبعدها نجرّب الموقع
    void locationState().then(async (st) => {
      if (st === 'granted') {
        // ماننتظرش الموقع أكتر من 2.5 ثانية — لو اتأخر نعرض القايمة الأول
        const at = await Promise.race([getMyCoords(false), new Promise<null>((r) => setTimeout(() => r(null), 2500))]);
        if (!alive) return;
        if (at) {
          const ok = await loadWithLocation(false);
          if (alive) setNoLoc(!ok);
          return;
        }
      }
      void plain();
      const ok = await loadWithLocation(false);
      if (alive) setNoLoc(!ok);
    });
    return () => {
      alive = false;
    };
  }, [session, ver]);

  // بيجيب موقع العميل ويعيد تحميل المغاسل بالمسافات. ask = العميل ضغط "شغّل الموقع"
  async function loadWithLocation(ask: boolean): Promise<boolean> {
    const at = await getMyCoords(ask);
    if (!at) return false;
    try {
      const l = await getLaundries({ lat: at.lat, lng: at.lng });
      setLaundries(l);
      setLoadErr(false);
    } catch {
      // نسيب القايمة اللي ظاهرة؛ ولو مفيش قايمة خالص نجرّب من غير موقع (بيرجع من الكاش لو موجود)
      getLaundries()
        .then((l) => {
          setLaundries((cur) => cur ?? l);
          setLoadErr(false);
        })
        .catch(() => setLoadErr(true));
    }
    return true;
  }
  const [noLoc, setNoLoc] = useState(false);
  // السحب لتحت: المغاسل من السيرفر على طول (بالموقع لو متاح) + نشيك على نسخة الكتالوج
  const refreshControl = usePullRefresh(async () => {
    const at = await getMyCoords(false);
    const l = await getLaundries({ lat: at?.lat, lng: at?.lng, force: true });
    setLaundries(l);
    setLoadErr(false);
  }, headH);
  // الشبكة فشلت: نعيد الطلب من غير كاش
  const retry = () => {
    getLaundries({ force: true })
      .then((l) => {
        setLaundries(l);
        setLoadErr(false);
      })
      .catch(() => setLoadErr(true));
  };
  const askLocation = async () => setNoLoc(!(await loadWithLocation(true)));

  const results = useMemo(() => {
    const n = normalizeAr(q.trim());
    if (!n || !laundries) return null;
    return laundries.filter((p) => normalizeAr(p.business_name).includes(n) || normalizeAr(p.description).includes(n));
  }, [q, laundries]);

  useFocusEffect(
    useCallback(() => {
      wireCatalogChecks();
      void checkCatalog();
    }, []),
  );

  // قسم بيتحمّل مرة واحدة وبعدها بيتحفظ
  const pickCat = (id: string | null) => {
    setCatId(id);
    if (id && !byCat[id]) {
      void getCategoryPage(id).then((pg) => setByCat((m) => ({ ...m, [id]: pg.providers })));
    }
  };

  const searching = q.trim().length > 0;
  const raw: ProviderCard[] | null = searching ? results : catId ? byCat[catId] ?? null : loadErr && !laundries ? [] : laundries;
  // المتاحين الأول، واللي مش متاحين في الآخر (الترتيب جوه كل مجموعة زي ما جه من السيرفر)
  const list = useMemo(() => (raw ? openFirst(raw) : null), [raw]);
  const hello = hour >= 5 && hour < 16 ? tr('صباح الخير', 'Good morning') : tr('مساء الخير', 'Good evening');
  const first = me?.first_name || '';
  const initial = (first || '؟').charAt(0).toUpperCase();
  const rowH = listW ? Math.max(140, Math.min(165, Math.round(((listW - 24) / 3) * 1.4))) : 145;

  return (
    <View style={styles.page}>
      <GlowBg />
      {/* ===== الهيدر الملوّن ===== */}
      <View onLayout={(e) => setHeadH(e.nativeEvent.layout.height)} style={[styles.header, WEB_FROST, { paddingTop: insets.top + 8 }]}>
        {Platform.OS === 'ios' ? <BlurView intensity={40} tint="default" style={StyleSheet.absoluteFill} /> : null}
        <LinearGradient colors={c.gradient} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={[StyleSheet.absoluteFill, { opacity: Platform.OS === 'android' ? 0.95 : 0.74 }]} />
        <View style={styles.glow} />
        <View style={styles.glow2} />
        <LinearGradient colors={['rgba(255,255,255,0.22)', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.sheen} />
        <Animated.View style={[styles.inner, headAnim]}>
          <View style={styles.headRow}>
            <View style={styles.helloRow}>
              <Pressable onPress={() => router.push('/profile' as never)} onHoverIn={() => setAvHover(true)} onHoverOut={() => setAvHover(false)} style={[styles.avatar, avHover && styles.avatarHover]} accessibilityLabel={tr('حسابي', 'Profile')}>
                <Avatar uri={me?.avatar_url} size={52} />
              </Pressable>
              <View style={styles.helloCol}>
                <Text style={[styles.hello, { textAlign: lang === 'ar' ? 'right' : 'left' }]} numberOfLines={1}>{hello}</Text>
                {first ? <Text style={[styles.name, { textAlign: lang === 'ar' ? 'right' : 'left' }]} numberOfLines={1} adjustsFontSizeToFit>{first}</Text> : null}
              </View>
            </View>
            <BellButton />
          </View>
          <Text style={styles.tagline}>{t('tagline')}</Text>
                    <View style={styles.tools}>
        {/* ===== كبسولات الأقسام ===== */}
        {!searching && cats.length > 1 ? <CatTiles cats={cats} catId={catId} onPick={pickCat} icon={catIcon} name={catName} /> : null}

        {/* ===== البحث العايم ===== */}
        <View style={styles.search}>
          <SearchField onDark value={q} onChangeText={setQ} placeholder={tr('دوّر على مغسلة', 'Search for a laundry')} />
        </View>
          </View>
        </Animated.View>
      </View>

      <Animated.View style={[styles.inner, styles.body, bodyAnim]}>
        {/* ===== القايمة: هي بس اللي بتتسحب ===== */}
        <View style={styles.listArea} onLayout={(e) => setListW(e.nativeEvent.layout.width)}>
          <ScrollView refreshControl={refreshControl} style={{ flex: 1 }} contentContainerStyle={[styles.listContent, { paddingTop: headH + 12, paddingBottom: Math.max(insets.bottom, 12) + 100 }]} showsVerticalScrollIndicator={false}>
            {noLoc && !searching && list && list.length > 0 ? (
              <Pressable onPress={() => void askLocation()} style={styles.locPill} accessibilityRole="button">
                <Ionicons name="navigate-circle-outline" size={18} color={c.accentText} />
                <Text style={styles.locText}>{tr('شغّل الموقع عشان تشوف بُعد كل مغسلة عنك', 'Turn on location to see how far each laundry is')}</Text>
              </Pressable>
            ) : null}
            {list === null ? <ListSkeleton rows={3} height={rowH} radius={22} gap={12} /> : null}
            {list !== null && list.length === 0 ? (
              <View style={styles.emptyWrap}>
                <View style={styles.emptyIcon}>
                  <Ionicons name={searching ? 'search-outline' : 'storefront-outline'} size={28} color={c.accentText} />
                </View>
                <Text style={styles.empty}>
                  {searching
                    ? tr('مفيش مغسلة بالاسم ده', 'No laundry with that name')
                    : loadErr
                      ? tr('مقدرناش نجيب المغاسل، اتأكد من النت وحاول تاني', "Couldn't load laundries, check your connection")
                      : tr('لسه مفيش مغاسل هنا', 'No laundries here yet')}
                </Text>
                {loadErr && !searching ? (
                  <Pressable onPress={retry} style={styles.retry} accessibilityRole="button">
                    <Ionicons name="refresh" size={16} color="#FFFFFF" />
                    <Text style={styles.retryText}>{tr('حاول تاني', 'Try again')}</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            {(list ?? []).map((p) => (
              <ProviderRow key={p.id} p={p} height={rowH} />
            ))}
          </ScrollView>
        </View>
      </Animated.View>
    </View>
  );
}

const WEB_FROST = Platform.OS === 'web' ? ({ backdropFilter: 'blur(18px) saturate(170%)', WebkitBackdropFilter: 'blur(18px) saturate(170%)' } as any) : null;

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    page: { flex: 1 },
    inner: { width: '100%', maxWidth: 720, alignSelf: 'center' },
    header: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 20, paddingBottom: 0, zIndex: 1, overflow: 'hidden', borderWidth: 0, borderTopWidth: 0, borderColor: 'rgba(255,255,255,0.28)', borderBottomLeftRadius: 30, borderBottomRightRadius: 30 },
    sheen: { position: 'absolute', top: 0, left: 0, right: 0, height: '65%', pointerEvents: 'none' },
    glow: { position: 'absolute', width: 260, height: 260, borderRadius: 130, top: -120, left: -80, backgroundColor: 'rgba(255,255,255,0.10)', pointerEvents: 'none' },
    glow2: { position: 'absolute', width: 180, height: 180, borderRadius: 90, bottom: -90, right: -50, backgroundColor: 'rgba(255,255,255,0.07)', pointerEvents: 'none' },
    headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    avatar: { padding: 2, borderRadius: 20, borderWidth: 2, borderColor: 'rgba(255,255,255,0.6)', backgroundColor: 'rgba(255,255,255,0.15)' },
    avatarText: { fontFamily: fonts.bold, fontSize: 19, color: '#FFFFFF' },
    avatarHover: { backgroundColor: 'rgba(255,255,255,0.32)', borderColor: '#FFFFFF', transform: [{ scale: 1.05 }] },
    helloRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
    helloCol: { flexShrink: 1, justifyContent: 'center' },
    hello: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16, color: 'rgba(255,255,255,0.85)' },
    name: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, color: '#FFFFFF', textTransform: 'uppercase', letterSpacing: 0.8 },
    tagline: { fontFamily: fonts.regular, fontSize: 13.5, color: 'rgba(255,255,255,0.82)', marginTop: 2 },
    body: { flex: 1, paddingHorizontal: 16 },
    tools: { marginHorizontal: -4 },
    search: {
      marginTop: 12,
      transform: [{ translateY: -16 }],
      borderRadius: 18,
      shadowColor: c.accent,
      shadowOpacity: 0.22,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 10 },
      elevation: 0,
    },
    chips: { gap: 8, paddingTop: 10, paddingBottom: 2 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 14,
      height: 38,
      borderRadius: 999,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.accentBorder,
    },
    chipOn: { backgroundColor: c.accent, borderColor: c.accent },
    chipText: { fontFamily: fonts.semibold, fontSize: 13, color: c.text },
    chipTextOn: { color: '#FFFFFF' },
    secRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, marginBottom: 4 },
    secLeft: { flexDirection: 'row', alignItems: 'center', gap: 9 },
    secBar: { width: 5, height: 20, borderRadius: 3 },
    sec: { fontFamily: fonts.bold, fontSize: 17, color: c.text },
    all: { fontFamily: fonts.semibold, fontSize: 13, color: c.accentText },
    listArea: { flex: 1, marginHorizontal: -16 },
    listContent: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 18, gap: 12 },
    emptyWrap: { alignItems: 'center', marginTop: 30, gap: 12 },
    locPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.accentBorder,
      backgroundColor: c.accentSoft,
    },
    locText: { flex: 1, fontFamily: fonts.semibold, fontSize: 13, color: c.accentText },
    emptyIcon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.accentSoft,
      borderWidth: 1.5,
      borderColor: c.accentBorder,
    },
    empty: { fontFamily: fonts.regular, color: c.textSecondary, textAlign: 'center' },
    retry: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 999, backgroundColor: c.accent },
    retryText: { fontFamily: fonts.semibold, fontSize: 13.5, color: '#FFFFFF' },
  });
