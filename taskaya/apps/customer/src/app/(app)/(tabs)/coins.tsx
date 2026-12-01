import { StyleSheet, Text, View } from 'react-native';
import { GlowBg } from '@/components/home/GlowBg';
import { CoinIcon } from '@/components/TabIcon';
import { tr } from '@/i18n';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts } from '@/theme';

// صفحة العملات — مبدئية (اللعبة اليومية جاية)
export default function CoinsScreen() {
  const { c } = useTheme();
  return (
    <View style={styles.wrap}>
      <GlowBg />
      <CoinIcon size={110} />
      <Text style={[styles.title, { color: c.ink }]}>{tr('العملات', 'Coins')}</Text>
      <Text style={[styles.sub, { color: c.textSecondary }]}>
        {tr('قريبًا: ادخل كل يوم واجمع عملات', 'Soon: open the app daily and collect coins')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  title: { fontFamily: fonts.bold, fontSize: 26, marginTop: 12 },
  sub: { fontFamily: fonts.semibold, fontSize: 14, textAlign: 'center' },
});
