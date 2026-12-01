import { useId } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { ClipPath, Defs, Ellipse, G, Line, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { OrbitLogo } from '@/components/ui/OrbitLogo';
import { tr } from '@/i18n';
import { CouponType } from '@/lib/coins';
import { fonts } from '@/theme';

// هوية تاسكاية ثابتة (مش بتتغير مع لون التطبيق)
const NAVY = '#0B1B3F';
const NAVY2 = '#16337A';
const LAVA = '#1F5BFF';
const LAVA_L = '#5C8DFF';

// شكل التذكرة: حواف مدورة + نص دايرة مقصوص من كل جنب (x,y = مكانها جوه SVG أكبر)
export function ticketPath(w: number, h: number, x = 0, y = 0) {
  const rc = Math.min(10, h * 0.2);
  const r = h * 0.14;
  const m = y + h / 2;
  return [
    `M ${x + rc} ${y}`,
    `H ${x + w - rc}`,
    `A ${rc} ${rc} 0 0 1 ${x + w} ${y + rc}`,
    `V ${m - r}`,
    `A ${r} ${r} 0 0 0 ${x + w} ${m + r}`,
    `V ${y + h - rc}`,
    `A ${rc} ${rc} 0 0 1 ${x + w - rc} ${y + h}`,
    `H ${x + rc}`,
    `A ${rc} ${rc} 0 0 1 ${x} ${y + h - rc}`,
    `V ${y + rc}`,
    `A ${rc} ${rc} 0 0 1 ${x + rc} ${y}`,
    'Z',
  ].join(' ');
}

type Props = { type: CouponType | null; value: number | null; width?: number; height?: number; tone?: 'gold' | 'blue'; compact?: boolean };

// تذكرة خصم تاسكاية: كحلي + Lava Blue + اللوجو في الكعب + الخصم كبير
export function Ticket({ type, value, width = 120, height = 60, tone = 'blue', compact = false }: Props) {
  const id = 't' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gold = tone === 'gold';
  const n = Number(value ?? 0);
  const P = ticketPath(width, height);
  const stub = compact ? 0 : Math.round(Math.min(width * 0.3, height * 1.05));
  const chip = Math.round(Math.min(stub - 12, height - 16));
  const mainW = width - stub;
  const ex = stub + mainW * 0.55;
  const ey = height * 0.55;
  const fs = Math.round(height * (compact ? 0.4 : 0.36));
  const big = height >= 56;
  return (
    <View style={[{ width, height }, styles.shadow, { shadowColor: gold ? '#E5A800' : LAVA }]}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={id + 'b'} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={NAVY2} />
            <Stop offset="1" stopColor={NAVY} />
          </LinearGradient>
          <RadialGradient id={id + 'g'} cx={stub + mainW * 0.7} cy={0} r={mainW * 0.8} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={LAVA} stopOpacity={0.6} />
            <Stop offset="1" stopColor={LAVA} stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id={id + 's'} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.16} />
            <Stop offset="0.55" stopColor="#FFFFFF" stopOpacity={0} />
          </LinearGradient>
          <ClipPath id={id + 'c'}>
            <Path d={P} />
          </ClipPath>
        </Defs>
        <Path d={P} fill={`url(#${id}b)`} />
        <Path d={P} fill={`url(#${id}g)`} />
        {/* مدار خفيف زي مدار اللوجو */}
        <G clipPath={`url(#${id}c)`}>
          <Ellipse cx={ex} cy={ey} rx={mainW * 0.6} ry={height * 0.3} transform={`rotate(-16 ${ex} ${ey})`} fill="none" stroke="#FFFFFF" strokeOpacity={0.1} strokeWidth={1.5} />
        </G>
        <Path d={P} fill={`url(#${id}s)`} />
        <Path d={P} fill="none" stroke={gold ? '#E5A800' : LAVA_L} strokeOpacity={0.8} strokeWidth={1.2} />
        {compact ? null : <Line x1={stub} y1={6} x2={stub} y2={height - 6} stroke="#FFFFFF" strokeOpacity={0.3} strokeWidth={1.2} strokeDasharray="3 3" />}
      </Svg>
      {compact ? null : (
      <View style={[styles.part, { left: 0, width: stub }]}>
        <View style={[styles.chip, { width: chip, height: chip, borderRadius: chip / 2 }]}>
          <OrbitLogo size={chip * 0.8} animated={false} />
        </View>
      </View>
      )}
      <View style={[styles.part, { left: stub, right: 0 }]}>
        {big ? <Text style={styles.brand}>TASKAYA</Text> : null}
        <Text style={[styles.val, { color: gold ? '#FFD45C' : '#FFFFFF', fontSize: fs, lineHeight: Math.round(fs * 1.25) }, WEB_LTR]}>
          {type === 'percent' ? `${n}%` : tr(`${n}ج`, `EGP ${n}`)}
        </Text>
        <Text style={[styles.off, { fontSize: Math.max(8, Math.round(height * 0.15)) }]}>{tr('خصم', 'OFF')}</Text>
      </View>
    </View>
  );
}

// على الويب الصفحة RTL فـ "15%" بتتقلب "%15" — نثبّت الرقم LTR
const WEB_LTR = Platform.OS === 'web' ? ({ writingDirection: 'ltr' } as object) : null;

const styles = StyleSheet.create({
  shadow: { shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 0 },
  part: { position: 'absolute', top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  chip: { backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'rgba(92,141,255,0.55)' },
  brand: { color: 'rgba(255,255,255,0.55)', fontFamily: fonts.bold, fontSize: 8, letterSpacing: 2.5 },
  val: { fontFamily: fonts.bold, textAlign: 'center' },
  off: { color: 'rgba(255,255,255,0.78)', fontFamily: fonts.semibold, marginTop: -2 },
});
