import { useEffect, useId, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, RadialGradient, Stop, Text as SvgText } from 'react-native-svg';
import { Ticket } from '@/components/coins/Ticket';
import { CoinIcon } from '@/components/TabIcon';
import { WheelSlice } from '@/lib/coins';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts } from '@/theme';

const TURNS = 6;
const RIM = 13; // عرض الإطار الدهبي
const PIN_W = 34;
const PIN_H = 42;
const TOP = 22; // العجلة بتبدأ تحت الدبوس بالمسافة دي

// نقطة على الدايرة: الزاوية من فوق مع عقارب الساعة
function pt(c: number, r: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return [c + r * Math.sin(a), c - r * Math.cos(a)];
}

type Props = { slices: WheelSlice[]; size: number; target: { index: number; key: number } | null; onDone: () => void };

export function Wheel({ slices, size, target, onDone }: Props) {
  const { c } = useTheme();
  // ids مختلفة لكل نسخة (Chrome مش بيرسم التدرّج لو فيه id متكرر في نسخة مخفية)
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const id = (k: string) => `w${uid}${k}`;
  const n = Math.max(slices.length, 1);
  const seg = 360 / n;
  const C = size / 2;
  const R = C - RIM;
  // الوضع الأساسي: خانة الكوبون تحت الدبوس
  const k = Math.max(0, slices.findIndex((s) => s.kind === 'coupon'));
  const home = -((k + 0.5) * seg);
  const [rot] = useState(() => new Animated.Value(home));
  const cur = useRef(home);

  // السيرفر بيختار الخانة → العجلة تلف وتقف عليها → بعد ثانية ترجع للوضع الأساسي من أقصر طريق
  useEffect(() => {
    if (!target) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const mid = (target.index + 0.5) * seg + (Math.random() - 0.5) * seg * 0.6;
    const delta = (((-mid - cur.current) % 360) + 360) % 360;
    const to = cur.current + 360 * TURNS + delta;
    cur.current = to;
    Animated.timing(rot, { toValue: to, duration: 4600, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(() => {
      onDone();
      t = setTimeout(() => {
        const now = cur.current % 360;
        rot.setValue(now);
        const back = ((((home - now) % 360) + 540) % 360) - 180;
        cur.current = now + back;
        Animated.timing(rot, { toValue: cur.current, duration: 900, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start();
      }, 1100);
    });
    return () => {
      if (t) clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.key]);

  const spin = rot.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] });
  const hub = Math.round(size * 0.22);
  const bulbs = n * 3;
  const TW = Math.round(R * 0.42);
  const TH = Math.round(TW * 0.62);
  const TY = C - R * 0.7;

  return (
    <View style={{ width: size, height: size + TOP }}>
      <View style={[styles.glow, { width: size, height: size, borderRadius: C, top: TOP, shadowColor: c.accent }]}>
        <Animated.View style={{ width: size, height: size, transform: [{ rotate: spin }] }}>
          <Svg width={size} height={size}>
            <Defs>
              <LinearGradient id={id('rim')} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#FFF1B8" />
                <Stop offset="0.35" stopColor="#E5A800" />
                <Stop offset="0.7" stopColor="#A86E00" />
                <Stop offset="1" stopColor="#FFD45C" />
              </LinearGradient>
              <RadialGradient id={id('a')} cx={C} cy={C} r={R} gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={c.accentLight} />
                <Stop offset="1" stopColor={c.accent} />
              </RadialGradient>
              <RadialGradient id={id('b')} cx={C} cy={C} r={R} gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={c.accent} />
                <Stop offset="1" stopColor={c.accentDark} />
              </RadialGradient>
              <RadialGradient id={id('g')} cx={C} cy={C} r={R} gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#FFF3C4" />
                <Stop offset="0.55" stopColor="#F7C431" />
                <Stop offset="1" stopColor="#C7880A" />
              </RadialGradient>
              <LinearGradient id={id('c')} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#FFE9A3" />
                <Stop offset="1" stopColor="#D99A0B" />
              </LinearGradient>
            </Defs>
            <Circle cx={C} cy={C} r={C} fill={`url(#${id('rim')})`} />
            <Circle cx={C} cy={C} r={R + 2} fill="#0B1B3F" opacity={0.45} />
            {slices.map((s, i) => {
              const a0 = i * seg;
              const [x0, y0] = pt(C, R, a0);
              const [x1, y1] = pt(C, R, a0 + seg);
              const big = s.kind === 'coupon';
              const fill = s.color ?? `url(#${id(big ? 'g' : i % 2 ? 'b' : 'a')})`;
              return (
                <G key={s.id}>
                  <Path d={`M ${C} ${C} L ${x0} ${y0} A ${R} ${R} 0 0 1 ${x1} ${y1} Z`} fill={fill} />
                  <G transform={`rotate(${a0 + seg / 2} ${C} ${C})`}>
                    {big ? null : (
                      <>
                        <SvgText x={C} y={C - R * 0.68} textAnchor="middle" fill="#FFFFFF" fontSize={18} fontFamily={fonts.bold}>
                          {String(s.coins)}
                        </SvgText>
                        <Circle cx={C} cy={C - R * 0.5} r={6} fill={`url(#${id('c')})`} stroke="#FFF3C4" strokeWidth={1} />
                        <Circle cx={C} cy={C - R * 0.5} r={3.2} fill="none" stroke="#A86E00" strokeWidth={0.9} />
                      </>
                    )}
                  </G>
                </G>
              );
            })}
            {slices.map((_, i) => {
              const [x, y] = pt(C, R, i * seg);
              return <Line key={'l' + i} x1={C} y1={C} x2={x} y2={y} stroke="#FFE9A3" strokeOpacity={0.9} strokeWidth={1.6} />;
            })}
            {Array.from({ length: bulbs }, (_, i) => {
              const [x, y] = pt(C, C - RIM / 2, i * (360 / bulbs));
              const on = i % 2 === 0;
              return (
                <G key={'b' + i}>
                  <Circle cx={x} cy={y} r={4.2} fill="#FFFFFF" opacity={on ? 0.35 : 0.15} />
                  <Circle cx={x} cy={y} r={2.3} fill={on ? '#FFFFFF' : '#FFF3C4'} />
                </G>
              );
            })}
          </Svg>
          {slices.map((s, i) =>
            s.kind === 'coupon' ? (
              <View key={'t' + s.id} style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${(i + 0.5) * seg}deg` }], pointerEvents: 'none' }]}>
                <View style={{ position: 'absolute', left: C - TW / 2, top: TY - TH / 2 }}>
                  <Ticket type={s.coupon_type} value={s.coupon_value} width={TW} height={TH} tone="gold" compact />
                </View>
              </View>
            ) : null,
          )}
        </Animated.View>
        {/* إضاءة ثابتة فوق العجلة (مش بتلف معاها) */}
        <Svg width={size} height={size} style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}>
          <Defs>
            <RadialGradient id={id('v')} cx={C} cy={C} r={R} gradientUnits="userSpaceOnUse">
              <Stop offset="0.6" stopColor="#000000" stopOpacity={0} />
              <Stop offset="1" stopColor="#000000" stopOpacity={0.22} />
            </RadialGradient>
            <LinearGradient id={id('s')} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.12} />
              <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Circle cx={C} cy={C} r={R} fill={`url(#${id('v')})`} />
          <Ellipse cx={C} cy={C - R * 0.45} rx={R * 0.78} ry={R * 0.5} fill={`url(#${id('s')})`} />
        </Svg>
        <View style={[styles.hub, { width: hub, height: hub, borderRadius: hub / 2, left: C - hub / 2, top: C - hub / 2 }]}>
          <CoinIcon size={hub * 0.7} />
        </View>
      </View>
      <Svg width={PIN_W} height={PIN_H} style={[styles.pin, { left: C - PIN_W / 2 }]}>
        <Defs>
          <LinearGradient id={id('p')} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#FFE9A3" />
            <Stop offset="0.5" stopColor="#E5A800" />
            <Stop offset="1" stopColor="#A86E00" />
          </LinearGradient>
        </Defs>
        <Path d="M17 40 C11 31 4 23 4 15 A13 13 0 1 1 30 15 C30 23 23 31 17 40 Z" fill={`url(#${id('p')})`} stroke="#FFFFFF" strokeWidth={2.5} strokeLinejoin="round" />
        <Circle cx={17} cy={15} r={5} fill="#FFFFFF" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  glow: { position: 'absolute', left: 0, shadowOpacity: 0.35, shadowRadius: 22, shadowOffset: { width: 0, height: 12 }, elevation: 0 },
  hub: {
    position: 'absolute',
    backgroundColor: '#FFFFFF',
    borderWidth: 4,
    borderColor: '#E5A800',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 0,
  },
  pin: { position: 'absolute', top: 0 },
});
