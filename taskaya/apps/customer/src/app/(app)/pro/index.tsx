import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { ComponentProps, useCallback, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { oldestFirst } from '@/components/pro/Ago';
import { JobCard } from '@/components/pro/JobCard';
import { ProEmpty, ProError, ProGlass, ProSection } from '@/components/pro/ProGlass';
import { HeaderPill, HeaderRing, HeaderRow, HeaderStat, HeaderTitle, ProScreen } from '@/components/pro/ProScreen';
import { Btn, L, money, NEW_STATUSES } from '@/components/pro/ProUI';
import { Mode, RequestSheet } from '@/components/pro/RequestSheet';
import { Avatar } from '@/components/EditProfileSheet';
import { BellButton } from '@/components/ui/BellButton';
import { usePullRefresh } from '@/components/ui/Refresh';
import { ListSkeleton } from '@/components/ui/Skeleton';
import { tr } from '@/i18n';
import { getMyLedger, getMyProvider, getProBookings, LedgerRow, ProBooking, ProProfile, setAvailable } from '@/lib/provider';
import { useMyProfile } from '@/lib/profile';
import { useOnPush, usePushSetup } from '@/lib/push';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
const GREEN = '#16A34A';
const AMBER = '#D97706';
const GREY = '#64748B';

const sameDay = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();
const tm = (iso: string | null) => (iso ? new Date(iso).getTime() : Number.MAX_SAFE_INTEGER);
const bySched = (a: ProBooking, b: ProBooking) => tm(a.scheduled_at) - tm(b.scheduled_at);
const clock = (iso: string) => new Date(iso).toLocaleTimeString(tr('ar-EG', 'en-US'), { hour: 'numeric', minute: '2-digit' });

// الشغل اللي لسه مخلصش بس (المكتمل/الملغي/المرفوض بيختفي من هنا ويفضل في الطلبات)
const GROUPS: { k: string; ar: string; en: string; icon: IconName; color: string; match: (s: string) => boolean; sort: (a: ProBooking, b: ProBooking) => number }[] = [
  { k: 'new', ar: 'مستنية ردك', en: 'Waiting for your reply', icon: 'flash', color: AMBER, match: (s) => NEW_STATUSES.includes(s), sort: oldestFirst },
  { k: 'active', ar: 'شغالة دلوقتي', en: 'In progress', icon: 'construct', color: '#7C3AED', match: (s) => s === 'in_progress', sort: bySched },
  { k: 'confirmed', ar: 'مؤكدة', en: 'Confirmed', icon: 'checkmark-circle', color: GREEN, match: (s) => s === 'confirmed', sort: bySched },
  { k: 'waiting', ar: 'مستني رد العميل', en: 'Waiting for the customer', icon: 'hourglass', color: GREY, match: (s) => s === 'awaiting_customer_approval', sort: oldestFirst },
];

export default function ProHome() {
  const { c } = useTheme();
  const { session } = useAuth();
  const uid = session?.user.id ?? '';
  usePushSetup(uid || undefined);
  const profile = useMyProfile();

  const [me, setMe] = useState<ProProfile | null>(null);
  const [list, setList] = useState<ProBooking[] | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [ledger, setLedger] = useState<LedgerRow[] | null>(null);
  const [avBusy, setAvBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sheet, setSheet] = useState<{ id: string; mode: Mode } | null>(null);
  const [hour] = useState(() => new Date().getHours());
  const [nextHover, setNextHover] = useState(false);

  const load = useCallback(
    (force = false) => {
      if (!uid) return Promise.resolve();
      return Promise.all([
        getMyProvider(uid, force).then(setMe),
        getProBookings(uid, force).then(
          (l) => {
            setList(l);
            setLoadErr(false);
          },
          () => setLoadErr(true), // خطأ في النت/السيرفر ≠ "مفيش طلبات"
        ),
        getMyLedger(uid, force).then(setLedger),
      ]);
    },
    [uid],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  useOnPush(useCallback(() => void load(true), [load]));
  const refreshControl = usePullRefresh(() => load(true)); // السحب لتحت = من السيرفر على طول

  const all = list ?? [];
  const groups = GROUPS.map((g) => ({ ...g, items: all.filter((b) => g.match(b.status)).sort(g.sort) })).filter((g) => g.items.length > 0);
  const fresh = all.filter((b) => NEW_STATUSES.includes(b.status));
  const today = all.filter((b) => (b.status === 'confirmed' || b.status === 'in_progress') && b.scheduled_at && sameDay(b.scheduled_at)).sort(bySched);
  // eslint-disable-next-line react-hooks/purity -- 'now' must be fresh on every render
  const next = today.find((b) => b.status === 'in_progress') ?? today.find((b) => tm(b.scheduled_at) >= Date.now() - 3600_000);
  const sheetB = sheet ? (all.find((b) => b.id === sheet.id) ?? null) : null;
  const balance = (ledger ?? []).reduce((a, r) => a + r.amount, 0);
  const owes = balance > 0.004;
  const credit = balance < -0.004;
  const on = !!me?.is_available;

  const toggle = async (v: boolean) => {
    if (!me || avBusy || v === on) return;
    setErr('');
    setAvBusy(true);
    setMe((m) => (m ? { ...m, is_available: v } : m)); // يتغيّر على طول
    const e = await setAvailable(uid, v);
    setAvBusy(false);
    if (e) {
      setMe((m) => (m ? { ...m, is_available: !v } : m)); // الحفظ فشل → يرجع زي ما كان
      setErr(e);
    }
  };

  const goRequests = () => router.navigate('/pro/requests' as never);
  const openJob = (id: string) => router.navigate({ pathname: '/pro/requests', params: { open: id } } as never);

  const owner = profile?.first_name || profile?.full_name || session?.user.user_metadata?.full_name || '';
  const hello = hour >= 5 && hour < 16 ? tr('صباح الخير', 'Good morning') : tr('مساء الخير', 'Good evening');
  const rating = me && me.rating_count > 0 ? `★ ${me.rating_avg.toFixed(1)} (${me.rating_count})` : tr('★ جديد', '★ New');

  const header = (
    <>
      <HeaderTitle
        lead={
          <HeaderRing>
            <Avatar uri={profile?.avatar_url} size={52} />
          </HeaderRing>
        }
        small={hello}
        title={owner || '…'}
        sub={`${rating} · ${on ? tr('ظاهر للحجز', 'Bookable') : tr('مقفول', 'Closed')}`}
        right={<BellButton />}
      />

      {/* التوفر: نفس setAvailable + الرجوع لو الحفظ فشل */}
      <View style={{ gap: 6 }}>
        <HeaderRow>
          <HeaderPill grow role="radio" dot={GREEN} label={tr('متاح', 'Available')} on={on && !!me} disabled={!me || avBusy} onPress={() => void toggle(true)} />
          <HeaderPill grow role="radio" icon="moon" label={tr('مش متاح', 'Away')} on={!on && !!me} disabled={!me || avBusy} onPress={() => void toggle(false)} />
        </HeaderRow>
        <Text style={st.hint} numberOfLines={2}>
          {on ? tr('العملاء يقدروا يحجزوا معاك دلوقتي', 'Customers can book you now') : tr('العملاء هيشوفوك بس مش هيقدروا يحجزوا', "Customers see you but can't book")}
        </Text>
        {err ? (
          <View style={st.errPill}>
            <Ionicons name="alert-circle" size={14} color={c.dangerText} />
            <Text style={[st.errText, { color: c.dangerText }]} numberOfLines={2}>{err}</Text>
          </View>
        ) : null}
      </View>

      <HeaderRow>
        <HeaderStat num={list ? String(fresh.length) : '…'} label={tr('طلبات جديدة', 'New requests')} onPress={goRequests} />
        <HeaderStat num={list ? String(today.length) : '…'} label={tr('شغل النهارده', "Today's jobs")} onPress={goRequests} />
        <HeaderStat
          num={ledger ? money(Math.abs(balance)) : '…'}
          label={owes ? tr('عليك', 'You owe') : credit ? tr('ليك', 'Your credit') : tr('الرصيد', 'Balance')}
          onPress={() => router.navigate('/pro/wallet' as never)}
        />
      </HeaderRow>
    </>
  );

  return (
    <ProScreen
      header={header}
      refreshControl={refreshControl}
      overlay={
        sheet && sheetB ? (
          <RequestSheet
            key={`${sheet.id}-${sheet.mode}`}
            b={sheetB}
            initialMode={sheet.mode}
            onClose={() => setSheet(null)}
            onDone={() => {
              setSheet(null);
              void load(true);
            }}
          />
        ) : null
      }
    >
      {/* الشغلانة الجاية النهارده */}
      {next && next.scheduled_at ? (
        <Pressable
          onPress={() => openJob(next.id)}
          onHoverIn={() => setNextHover(true)}
          onHoverOut={() => setNextHover(false)}
          accessibilityRole="button"
          style={({ pressed }) => [WEB_PRESS, { marginBottom: 12 }, pressed && { transform: [{ scale: 0.99 }] }]}
        >
          <ProGlass on style={[st.next, nextHover && { shadowOpacity: c.isDark ? 0.4 : 0.26 }]}>
            <View style={[st.nextIcon, { backgroundColor: c.accentSoft }]}>
              <Ionicons name={next.status === 'in_progress' ? 'construct' : 'time'} size={20} color={c.accentText} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[st.nextSmall, { color: c.textSecondary }]}>
                {next.status === 'in_progress' ? tr('شغال فيها دلوقتي', 'Working on it now') : tr('الشغلانة الجاية النهارده', 'Next job today')}
              </Text>
              <Text style={[st.nextTitle, { color: c.ink }]} numberOfLines={1}>
                {`${clock(next.scheduled_at)} · ${next.services ? tr(next.services.name_ar, next.services.name_en) : ''}`}
              </Text>
            </View>
            <Ionicons name={tr('chevron-back', 'chevron-forward') as IconName} size={20} color={c.accentText} />
          </ProGlass>
        </Pressable>
      ) : null}

      {loadErr ? <ProError onRetry={() => void load(true)} /> : null}
      {list === null && !loadErr ? <ListSkeleton rows={2} height={150} /> : null}
      {list !== null && !loadErr && groups.length === 0 ? (
        <ProEmpty
          icon="cafe-outline"
          title={tr('مفيش شغل دلوقتي', 'No active jobs')}
          sub={tr('هيوصلك إشعار أول ما يجي طلب جديد. اتأكد إن خدماتك متفعّلة.', "You'll get a notification for new requests. Make sure your services are active.")}
          action={<Btn title={tr('خدماتي', 'My services')} icon="briefcase" kind="ghost" onPress={() => router.navigate('/pro/services' as never)} />}
        />
      ) : null}

      {groups.map((g) => (
        <View key={g.k}>
          <ProSection icon={g.icon} color={g.color} label={L(g)} count={g.items.length} />
          {g.items.map((b) => (
            <JobCard key={b.id} b={b} onOpen={(mode) => setSheet({ id: b.id, mode })} onChanged={() => void load(true)} />
          ))}
        </View>
      ))}
    </ProScreen>
  );
}

const WEB_PRESS = Platform.OS === 'web' ? ({ outlineStyle: 'none', cursor: 'pointer' } as any) : null;

const st = StyleSheet.create({
  hint: { fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.82)', paddingHorizontal: 4 },
  errPill: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.92)' },
  errText: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 12 },
  next: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  nextIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  nextSmall: { fontFamily: fonts.regular, fontSize: 12 },
  nextTitle: { fontFamily: fonts.bold, fontSize: 15, marginTop: 1 },
});
