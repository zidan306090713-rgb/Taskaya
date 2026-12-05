import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { tr } from '@/i18n';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts } from '@/theme';

const GREEN = '#22C55E';
const R = 40;
const CIRC = 2 * Math.PI * R;
const CHECK = 100; // طول علامة الصح تقريبًا
const ND = Platform.OS !== 'web';
const WEB_BLUR = Platform.OS === 'web' ? ({ backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' } as any) : null;

/** شاشة نجاح الحجز: دايرة خضرا بتترسم + علامة صح طرفها طالع برّه + "تم إرسال طلبك" */
export function BookingSuccess({ onDone, note }: { onDone: () => void; note?: string }) {
  const { c } = useTheme();
  const [ring] = useState(() => new Animated.Value(0));
  const [tick] = useState(() => new Animated.Value(0));
  const [pop] = useState(() => new Animated.Value(0));
  const [txt] = useState(() => new Animated.Value(0));
  const [r, setR] = useState(0);
  const [k, setK] = useState(0);

  useEffect(() => {
    const a = ring.addListener(({ value }) => setR(value));
    const b = tick.addListener(({ value }) => setK(value));
    Animated.parallel([
      Animated.spring(pop, { toValue: 1, friction: 6, tension: 80, useNativeDriver: ND }),
      Animated.sequence([
        Animated.timing(ring, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
        Animated.timing(tick, { toValue: 1, duration: 360, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
        Animated.spring(txt, { toValue: 1, friction: 7, useNativeDriver: ND }),
      ]),
    ]).start();
    const t = setTimeout(onDone, note ? 4200 : 2200);
    return () => {
      ring.removeListener(a);
      tick.removeListener(b);
      clearTimeout(t);
    };
  }, []);

  return (
    <View style={[StyleSheet.absoluteFill, styles.wrap, { backgroundColor: c.isDark ? 'rgba(6,13,32,0.94)' : 'rgba(244,246,250,0.95)' }, WEB_BLUR]}>
      <Animated.View style={{ transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }}>
        <Svg width={150} height={150} viewBox="0 0 120 120">
          <Path d="M56 22 a40 40 0 1 1 0 80 a40 40 0 1 1 0 -80"
            fill={`rgba(34,197,94,${(0.12 * r).toFixed(3)})`}
            stroke={GREEN}
            strokeWidth={6}
            strokeLinecap="round"
            strokeOpacity={r > 0.01 ? 1 : 0}
            strokeDasharray={`${CIRC} ${CIRC}`}
            strokeDashoffset={CIRC * (1 - r)}
          />
          <Path
            d="M36 62 L52 78 L102 20"
            fill="none"
            stroke={GREEN}
            strokeWidth={8}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity={k > 0.01 ? 1 : 0}
            strokeDasharray={`${CHECK} ${CHECK}`}
            strokeDashoffset={CHECK * (1 - k)}
          />
        </Svg>
      </Animated.View>
      {k >= 1 ? (
        <Animated.View
          style={{
            transform: [{ translateY: txt.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
            opacity: Platform.OS === 'android' ? 1 : txt,
          }}>
          <Text style={[styles.title, { color: c.text }]}>{tr('تم إرسال طلبك', 'Your request was sent')}</Text>
          {note ? (
            <View style={styles.toast}>
              <Text style={styles.toastText}>{note}</Text>
            </View>
          ) : null}
        </Animated.View>
      ) : (
        <View style={styles.spacer} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { zIndex: 50, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.bold, fontSize: 22, marginTop: 14, textAlign: 'center' },
  spacer: { height: 44 },
  toast: { marginTop: 16, marginHorizontal: 24, backgroundColor: 'rgba(11,27,63,0.92)', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999 },
  toastText: { color: '#FFFFFF', fontFamily: fonts.semibold, fontSize: 13, textAlign: 'center' },
});
