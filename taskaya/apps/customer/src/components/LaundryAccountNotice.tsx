import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GlowBg } from '@/components/home/GlowBg';
import { AuthCard } from '@/components/ui/AuthCard';
import { AuthHero } from '@/components/ui/AuthHero';
import { tr } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts } from '@/theme';

/** حساب مغسلة دخل على تطبيق العملاء: المغاسل بتشتغل من بوابة الويب بس */
export function LaundryAccountNotice() {
  const { c } = useTheme();
  const [busy, setBusy] = useState(false);

  async function out() {
    setBusy(true);
    await supabase.auth.signOut();
  }

  return (
    <View style={{ flex: 1 }}>
      <GlowBg />
      <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
        <AuthHero compact />
        <AuthCard style={styles.card}>
          <View style={styles.ring}>
            <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.icon}>
              <Ionicons name="storefront" size={28} color="#fff" />
            </LinearGradient>
          </View>
          <Text style={[styles.title, { color: c.ink }]}>{tr('ده حساب مغسلة', 'This is a laundry account')}</Text>
          <Text style={[styles.body, { color: c.textSecondary }]}>
            {tr(
              'التطبيق ده للعملاء بس. تقدر تتابع طلباتك وأسعارك ومحفظتك من بوابة المغاسل على الكمبيوتر.',
              'This app is for customers only. Manage your orders, prices and wallet from the laundry web portal.',
            )}
          </Text>
          <Pressable onPress={out} disabled={busy} style={({ pressed }) => [styles.btn, (pressed || busy) && { opacity: 0.85 }]}>
            <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
            <Text style={styles.btnText}>{busy ? tr('لحظة...', 'One moment...') : tr('تسجيل الخروج', 'Sign out')}</Text>
          </Pressable>
        </AuthCard>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: -64, marginHorizontal: 18, padding: 22, alignItems: 'center' },
  ring: { padding: 4, borderRadius: 40, backgroundColor: 'rgba(255,255,255,0.9)', marginBottom: 14 },
  icon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.bold, fontSize: 20, textAlign: 'center' },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 24, textAlign: 'center', marginTop: 8 },
  btn: { marginTop: 20, height: 50, alignSelf: 'stretch', borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  btnText: { fontFamily: fonts.bold, fontSize: 16, color: '#fff' },
});
