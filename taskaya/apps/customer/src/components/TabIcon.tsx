import { Ionicons } from '@expo/vector-icons';
import { useId } from 'react';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Stop } from 'react-native-svg';

// أيقونات التنقل: خطوط ناعمة، والمختار بياخد ملء خفيف بنفس اللون — والعملة دهبي دايمًا
type Props = { name: string; size?: number; color: string; focused?: boolean };

const ICONS: Record<string, { d: string; lines?: string; head?: boolean }> = {
  coins: {
    d: 'M3 12 A9 9 0 1 0 21 12 A9 9 0 1 0 3 12 Z',
    lines: 'M14.5 9.6 C14.2 8.6 13.2 8 12 8 C10.6 8 9.6 8.7 9.6 9.8 C9.6 12.3 14.6 11.4 14.6 14.1 C14.6 15.3 13.5 16 12 16 C10.7 16 9.7 15.4 9.4 14.4 M12 6.6 V8 M12 16 V17.4',
  },
  home: { d: 'M4 10.3 L12 4 L20 10.3 V18.6 A1.9 1.9 0 0 1 18.1 20.5 H14.6 V15.4 A1.1 1.1 0 0 0 13.5 14.3 H10.5 A1.1 1.1 0 0 0 9.4 15.4 V20.5 H5.9 A1.9 1.9 0 0 1 4 18.6 Z' },
  receipt: {
    d: 'M6.5 3.5 H17.5 A1.5 1.5 0 0 1 19 5 V20.5 L16.7 19 L14.35 20.5 L12 19 L9.65 20.5 L7.3 19 L5 20.5 V5 A1.5 1.5 0 0 1 6.5 3.5 Z',
    lines: 'M8.6 8.3 H15.4 M8.6 11.8 H15.4 M8.6 15.3 H12.4',
  },
  posts: {
    d: 'M5.5 4.5 H18.5 A2 2 0 0 1 20.5 6.5 V14.5 A2 2 0 0 1 18.5 16.5 H11.2 L7.2 19.8 V16.5 H5.5 A2 2 0 0 1 3.5 14.5 V6.5 A2 2 0 0 1 5.5 4.5 Z',
    lines: 'M7.6 8.8 H16.4 M7.6 12.2 H13.2',
  },
  person: { d: 'M5 20 C5.6 16.6 8.5 14.5 12 14.5 C15.5 14.5 18.4 16.6 19 20 A0.9 0.9 0 0 1 18.1 21 H5.9 A0.9 0.9 0 0 1 5 20 Z', head: true },
};

export function CoinIcon({ size = 24 }: { size?: number }) {
  // id مختلف لكل نسخة (على الويب Chrome مش بيرسم التدرّج لو النسخة الأولى مخفية)
  const id = 'coin' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFE9A3" />
          <Stop offset="0.45" stopColor="#F7C431" />
          <Stop offset="1" stopColor="#C7880A" />
        </LinearGradient>
        <LinearGradient id={id + 'r'} x1="0" y1="1" x2="1" y2="0">
          <Stop offset="0" stopColor="#A86E00" />
          <Stop offset="1" stopColor="#FFE08A" />
        </LinearGradient>
      </Defs>
      <Circle cx="12" cy="12" r="10.4" fill={`url(#${id}r)`} />
      <Circle cx="12" cy="12" r="8.6" fill={`url(#${id})`} />
      <Circle cx="12" cy="12" r="7.3" fill="none" stroke="#FFF3C4" strokeOpacity={0.75} strokeWidth={0.7} />
      <Path
        d="M14.5 9.6 C14.2 8.6 13.2 8 12 8 C10.6 8 9.6 8.7 9.6 9.8 C9.6 12.3 14.6 11.4 14.6 14.1 C14.6 15.3 13.5 16 12 16 C10.7 16 9.7 15.4 9.4 14.4 M12 6.6 V8 M12 16 V17.4"
        stroke="#7A4E00"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <Ellipse cx="8.4" cy="7.5" rx="2.6" ry="1.2" fill="#FFFFFF" opacity={0.6} transform="rotate(-38 8.4 7.5)" />
    </Svg>
  );
}

export function TabIcon({ name, size = 24, color, focused }: Props) {
  const ic = ICONS[name];
  // أي اسم تاني (زي تابات مقدم الخدمة) يفضل بأيقونات Ionicons
  if (!ic) return <Ionicons name={(focused ? name : `${name}-outline`) as any} size={size} color={color} />;
  const fill = focused ? color : 'none';
  const sw = focused ? 2 : 1.7;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={ic.d} fill={fill} fillOpacity={0.2} stroke={color} strokeWidth={sw} strokeLinejoin="round" strokeLinecap="round" />
      {ic.lines ? <Path d={ic.lines} stroke={color} strokeWidth={sw} strokeLinecap="round" fill="none" /> : null}
      {ic.head ? <Circle cx="12" cy="8.2" r="3.7" fill={fill} fillOpacity={0.2} stroke={color} strokeWidth={sw} /> : null}
    </Svg>
  );
}
