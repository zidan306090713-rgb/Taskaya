import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ProEmpty, ProGlass, ProSection } from '@/components/pro/ProGlass';
import { HeaderTitle, ProScreen } from '@/components/pro/ProScreen';
import { IconName, money, useProStyles } from '@/components/pro/ProUI';
import { ListSkeleton } from '@/components/ui/Skeleton';
import { lang, tr } from '@/i18n';
import { getMyLedger, LedgerRow } from '@/lib/provider';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts } from '@/theme';

const KIND: Record<string, { ar: string; en: string }> = {
  commission: { ar: 'عمولة حجز كاش', en: 'Cash booking fee' },
  online_earning: { ar: 'مستحقاتك من حجز أونلاين', en: 'Online booking earning' },
  settlement: { ar: 'سدّدت لتاسكاية', en: 'You paid TASKAYA' },
  payout: { ar: 'تاسكاية حوّلتلك', en: 'TASKAYA paid you' },
  adjustment: { ar: 'تسوية', en: 'Adjustment' },
};
const dateOf = (iso: string) =>
  new Date(iso).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' });

export default function ProWallet() {
  const { c } = useTheme();
  const s = useProStyles();
  const { session } = useAuth();
  const uid = session?.user.id ?? '';
  const [rows, setRows] = useState<LedgerRow[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (uid) getMyLedger(uid).then(setRows);
    }, [uid]),
  );

  const balance = (rows ?? []).reduce((a, r) => a + r.amount, 0);
  const owes = balance > 0.004;
  const credit = balance < -0.004;

  const header = (
    <>
      <HeaderTitle title={tr('المحفظة', 'Wallet')} sub={tr('حسابك مع تاسكاية', 'Your account with TASKAYA')} />
      <View style={st.hero}>
        <View style={st.heroTop}>
          <View style={st.heroIcon}>
            <Ionicons name="wallet-outline" size={18} color="#FFFFFF" />
          </View>
          <Text style={st.heroLabel}>{owes ? tr('عليك لتاسكاية', 'You owe TASKAYA') : credit ? tr('ليك عند تاسكاية', 'TASKAYA owes you') : tr('رصيدك', 'Your balance')}</Text>
        </View>
        <Text style={st.heroNum} numberOfLines={1} adjustsFontSizeToFit>{rows ? money(Math.abs(balance)) : '…'}</Text>
        <Text style={st.heroSub}>
          {tr(
            'الحجوزات الكاش بتتسجل عليك عمولتها، والأونلاين بيتسجل ليك صافيها — وأي مديونية بتتخصم من مستحقاتك.',
            'Cash bookings add the fee to what you owe; online bookings add your net earning — debts are deducted first.',
          )}
        </Text>
      </View>
    </>
  );

  return (
    <ProScreen header={header}>
      <ProSection icon="receipt-outline" label={tr('كشف الحساب', 'Statement')} count={rows?.length || undefined} />
      {rows === null ? <ListSkeleton rows={4} height={58} /> : null}
      {rows !== null && rows.length === 0 ? <ProEmpty icon="receipt-outline" title={tr('لسه مفيش حركات.', 'No transactions yet.')} /> : null}
      {rows && rows.length ? (
        <ProGlass style={st.list}>
          {rows.map((r, i) => {
            const k = KIND[r.kind] ?? { ar: r.kind, en: r.kind };
            return (
              <View key={r.id} style={[st.row, i < rows.length - 1 && { borderBottomWidth: 1, borderBottomColor: c.accentLine }]}>
                <View style={[st.ic, { backgroundColor: c.accentSoft }]}>
                  <Ionicons name={ICON[r.kind] ?? 'swap-horizontal-outline'} size={17} color={c.accentText} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={s.lTitle}>{lang === 'ar' ? k.ar : k.en}</Text>
                  <Text style={s.lSub}>
                    {dateOf(r.created_at)}
                    {r.booking ? ` · #${r.booking.booking_number}` : ''}
                    {r.note ? ` · ${r.note}` : ''}
                  </Text>
                </View>
                <Text style={r.amount > 0 ? s.plus : s.minus}>
                  {r.amount > 0 ? '+' : '−'} {money(Math.abs(r.amount))}
                </Text>
              </View>
            );
          })}
        </ProGlass>
      ) : null}
    </ProScreen>
  );
}

const ICON: Record<string, IconName> = {
  commission: 'receipt-outline',
  online_earning: 'card-outline',
  settlement: 'arrow-up-circle-outline',
  payout: 'arrow-down-circle-outline',
  adjustment: 'swap-horizontal-outline',
};

const st = StyleSheet.create({
  hero: { padding: 16, gap: 4, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heroIcon: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)' },
  heroLabel: { fontFamily: fonts.semibold, fontSize: 14, color: 'rgba(255,255,255,0.9)' },
  heroNum: { fontFamily: fonts.bold, fontSize: 34, color: '#FFFFFF', marginTop: 4 },
  heroSub: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: 'rgba(255,255,255,0.8)' },
  list: { paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  ic: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
