import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { layoutRTL, tr } from '@/i18n';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts } from '@/theme';

// الصفوف بنقلبها بإيدينا في العربي، فبنثبّت LTR عشان الويب ميقلبهاش تاني
const LTR = (Platform.OS === 'web' ? { writingDirection: 'ltr' } : { direction: 'ltr' }) as ViewStyle;
type Grad = [string, string, ...string[]];

type Props = { cost: number; points: number; busy: boolean; onPress: () => void };

// زرار لفّ العجلة: دهبي بارز (3D) بيغوص لما تضغطه + لمعة بتعدّي عليه
export function SpinButton({ cost, points, busy, onPress }: Props) {
  const { c } = useTheme();
  const row = { flexDirection: layoutRTL() ? 'row-reverse' : 'row' } as ViewStyle;
  const can = busy || points >= cost;
  const [w, setW] = useState(0);
  const [shine] = useState(() => new Animated.Value(0));
  const [turn] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!can || busy) return;
    shine.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shine, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.delay(1700),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [can, busy, shine]);

  useEffect(() => {
    if (!busy) return;
    turn.setValue(0);
    const loop = Animated.loop(Animated.timing(turn, { toValue: 1, duration: 700, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [busy, turn]);

  const spinDeg = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const tx = shine.interpolate({ inputRange: [0, 1], outputRange: [-90, w + 30] });
  const ink = can ? '#4A3200' : c.textSecondary;
  const face = (can ? ['#FFE38A', '#F7C431', '#E5A800'] : c.isDark ? ['#2E3440', '#232833'] : ['#EEF1F6', '#D3DAE4']) as Grad;
  const label = busy ? tr('بتلف...', 'Spinning...') : can ? tr('لف العجلة', 'Spin the wheel') : tr(`ناقصك ${cost - points} نقطة`, `${cost - points} more points`);

  return (
    <Pressable onPress={onPress} disabled={!can || busy} style={[styles.wrap, { outlineStyle: 'none' } as object]}>
      {({ pressed }) => (
        <View style={[styles.base, { backgroundColor: can ? '#B07400' : c.isDark ? '#171B22' : '#B8C2D1', shadowColor: can ? '#E5A800' : 'transparent' }]}>
          <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={[styles.face, { transform: [{ translateY: pressed || busy ? 3 : 0 }] }]}>
            <LinearGradient colors={face} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
            <LinearGradient colors={['rgba(255,255,255,0.55)', 'rgba(255,255,255,0)']} style={styles.sheen} />
            {can && !busy ? (
              <Animated.View style={[styles.shine, { transform: [{ translateX: tx }, { rotate: '20deg' }] }]}>
                <LinearGradient colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.65)', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
              </Animated.View>
            ) : null}
            <View style={[styles.content, row, LTR]}>
              <Animated.View style={busy ? { transform: [{ rotate: spinDeg }] } : null}>
                <Ionicons name={can ? 'sync' : 'lock-closed'} size={20} color={ink} />
              </Animated.View>
              <Text style={[styles.label, { color: ink }]}>{label}</Text>
              <View style={[styles.cost, row, LTR, { backgroundColor: can ? 'rgba(74,50,0,0.14)' : 'rgba(0,0,0,0.06)' }]}>
                <View style={styles.dot} />
                <Text style={[styles.costTxt, { color: ink }]}>{cost}</Text>
              </View>
            </View>
          </View>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch', marginTop: 4 },
  base: { height: 58, borderRadius: 29, paddingBottom: 4, shadowOpacity: 0.4, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 0 },
  face: { height: 54, borderRadius: 27, overflow: 'hidden', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.7)', justifyContent: 'center' },
  sheen: { position: 'absolute', top: 0, left: 0, right: 0, height: '50%' },
  shine: { position: 'absolute', top: -20, bottom: -20, left: 0, width: 50 },
  content: { alignItems: 'center', justifyContent: 'center', gap: 10 },
  label: { fontFamily: fonts.bold, fontSize: 17 },
  cost: { alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 28, borderRadius: 14 },
  dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#22C55E', borderWidth: 2.5, borderColor: '#FFFFFF' },
  costTxt: { fontFamily: fonts.bold, fontSize: 14 },
});
