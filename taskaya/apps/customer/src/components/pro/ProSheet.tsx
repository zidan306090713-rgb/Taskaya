import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { ComponentProps, ReactNode, useEffect, useState } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { isRTL, tr } from '@/i18n';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

const WEB_FROST = Platform.OS === 'web' ? ({ backdropFilter: 'blur(16px) saturate(160%)', WebkitBackdropFilter: 'blur(16px) saturate(160%)' } as any) : null;
const WEB_DIM = Platform.OS === 'web' ? ({ backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' } as any) : null;
const WEB_PRESS = Platform.OS === 'web' ? ({ outlineStyle: 'none', cursor: 'pointer' } as any) : null;

/**
 * شيت زجاجي لمقدم الخدمة — نفس LanguageSheet بالظبط:
 * شريط ملوّن فوق + أيقونة في حلقة بيضاء، وبيفتح في 100ms (تحريك + تكبير بسيط، من غير fade).
 */
export function ProSheet({ icon, title, hint, onClose, children }: { icon: IconName; title: string; hint?: string; onClose: () => void; children: ReactNode }) {
  const { c } = useTheme();
  const [anim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(anim, { toValue: 1, duration: 100, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [anim]);

  const sheetBg = c.isDark
    ? Platform.OS === 'android' ? 'rgba(21,26,36,0.97)' : 'rgba(21,26,36,0.78)'
    : Platform.OS === 'android' ? 'rgba(255,255,255,0.97)' : 'rgba(255,255,255,0.78)';

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={{ flex: 1, direction: isRTL ? 'rtl' : 'ltr' }}>
        <Pressable style={[styles.fill, styles.backdrop, WEB_DIM]} onPress={onClose} accessibilityLabel={tr('إغلاق', 'Close')} />
        <View style={styles.wrap}>
          <Animated.View
            style={[
              styles.sheet,
              WEB_FROST,
              { transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }, { scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] },
              { backgroundColor: sheetBg, borderColor: c.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.9)', shadowColor: c.accent },
            ]}
          >
            {Platform.OS === 'ios' ? <BlurView intensity={40} tint={c.isDark ? 'dark' : 'light'} style={styles.fill} /> : null}
            <View style={styles.band}>
              <LinearGradient colors={c.gradient} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={[styles.fill, { opacity: Platform.OS === 'android' ? 0.95 : 0.85 }]} />
              <View style={styles.glow} />
              <View style={styles.glow2} />
              <LinearGradient colors={['rgba(255,255,255,0.22)', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.sheen} />
              <Text style={styles.title} numberOfLines={2}>{title}</Text>
              <View style={styles.iconRing}>
                <View style={styles.iconIn}>
                  <Ionicons name={icon} size={28} color={c.accent} />
                </View>
              </View>
              {hint ? <Text style={styles.bandHint} numberOfLines={1}>{hint}</Text> : null}
              <Pressable onPress={onClose} hitSlop={10} style={({ pressed }) => [styles.close, WEB_PRESS, pressed && { transform: [{ scale: 0.94 }] }]} accessibilityRole="button" accessibilityLabel={tr('إغلاق', 'Close')}>
                <Ionicons name="close" size={18} color="#FFFFFF" />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.body} bounces={false} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}>
              {children}
            </ScrollView>
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  backdrop: { backgroundColor: 'rgba(5,15,35,0.45)' },
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, pointerEvents: 'box-none' },
  sheet: { width: '100%', maxWidth: 440, maxHeight: '88%', borderRadius: 26, borderWidth: 1, overflow: 'hidden', shadowOpacity: 0.3, shadowRadius: 24, shadowOffset: { width: 0, height: 10 } },
  band: { alignItems: 'center', paddingTop: 18, paddingBottom: 16, paddingHorizontal: 56, overflow: 'hidden', borderBottomLeftRadius: 24, borderBottomRightRadius: 24 },
  sheen: { position: 'absolute', top: 0, left: 0, right: 0, height: '65%', pointerEvents: 'none' },
  glow: { position: 'absolute', width: 220, height: 220, borderRadius: 110, top: -110, left: -70, backgroundColor: 'rgba(255,255,255,0.10)', pointerEvents: 'none' },
  glow2: { position: 'absolute', width: 160, height: 160, borderRadius: 80, bottom: -80, right: -40, backgroundColor: 'rgba(255,255,255,0.07)', pointerEvents: 'none' },
  title: { fontFamily: fonts.bold, fontSize: 18, color: '#FFFFFF', textAlign: 'center', marginBottom: 12 },
  iconRing: { padding: 3, borderRadius: 34, borderWidth: 2, borderColor: 'rgba(255,255,255,0.6)', backgroundColor: 'rgba(255,255,255,0.15)' },
  iconIn: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  bandHint: { fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.85)', textAlign: 'center', marginTop: 10 },
  close: { position: 'absolute', top: 14, end: 14, width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' },
  body: { padding: 18, paddingTop: 16, gap: 14 },
});
