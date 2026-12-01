import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Cairo_400Regular, Cairo_600SemiBold, Cairo_700Bold, useFonts } from '@expo-google-fonts/cairo';
import { NebulaBackground } from '@/components/ui/NebulaBackground';
import { AuthProvider } from '@/providers/AuthProvider';
import { ThemeRevealProvider } from '@/components/ThemeReveal';
import { AppThemeProvider, useTheme } from '@/providers/ThemeProvider';
import { initLang, isRTL, onLangChange } from '@/i18n';
import { IntroSplash } from '@/components/IntroSplash';
import { loadOnboarded, useOnboarded } from '@/lib/onboarding';

function Blank() {
  const { c } = useTheme();
  return <View style={{ flex: 1, backgroundColor: c.background }} />;
}

let booted = false;

function Shell() {
  const { c } = useTheme();
  const onboarded = useOnboarded();
  // مرة واحدة بس في كل فتحة (Shell بيتبني من جديد لما اللغة تتغير)
  const [boot, setBoot] = useState(() => {
    const first = !booted;
    booted = true;
    return first;
  });
  const navTheme = useMemo(
    () => ({
      ...DefaultTheme,
      dark: c.isDark,
      colors: {
        ...DefaultTheme.colors,
        background: 'transparent',
        card: 'transparent',
        border: 'transparent',
        primary: c.accentText,
        text: c.text,
      },
    }),
    [c]
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.background, direction: isRTL ? 'rtl' : 'ltr' }}>
      <NebulaBackground />
      <StatusBar style={c.isDark ? 'light' : 'dark'} />
      <View style={{ flex: 1, zIndex: 1 }}>
        <ThemeProvider value={navTheme}>
          <AuthProvider>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }} />
          </AuthProvider>
        </ThemeProvider>
      </View>
      {/* شاشة الفتح: كل مرة بعد أول مرة (أول مرة الانترو بيعرضها بالأنيميشن الكامل) */}
      {boot && onboarded ? <IntroSplash quick onDone={() => setBoot(false)} /> : null}
    </View>
  );
}

export default function RootLayout() {
  const [langReady, setLangReady] = useState(false);
  // لما اللغة تتغير: نعيد بناء التطبيق كله فورًا باللغة والاتجاه الجديد
  const [langKey, setLangKey] = useState(0);
  useEffect(() => onLangChange(() => setLangKey((k) => k + 1)), []);
  useEffect(() => {
    // loadOnboarded هنا عشان شاشة الفتح تعرف على طول (من غير ما الأب يبان لحظة)
    Promise.all([initLang(), loadOnboarded()]).finally(() => setLangReady(true));
  }, []);
  const [loaded] = useFonts({ Cairo_400Regular, Cairo_600SemiBold, Cairo_700Bold });
  return (
    <AppThemeProvider>
      <ThemeRevealProvider>{loaded && langReady ? <Shell key={langKey} /> : <Blank />}</ThemeRevealProvider>
    </AppThemeProvider>
  );
}
