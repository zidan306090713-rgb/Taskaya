import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { isRTL, tr } from '@/i18n';
import { MyReview, rateLaundry } from '@/lib/api';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts } from '@/theme';

const GOLD = '#F59E0B';
const WORDS: [string, string][] = [
  ['وحشة', 'Bad'],
  ['مش أحسن حاجة', 'Not great'],
  ['كويسة', 'OK'],
  ['حلوة جدًا', 'Very good'],
  ['ممتازة', 'Excellent'],
];

/** نجوم للعرض بس */
export function Stars({ value, size = 18 }: { value: number; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Ionicons key={i} name={i <= value ? 'star' : 'star-outline'} size={size} color={GOLD} />
      ))}
    </View>
  );
}

/**
 * تقييم المغسلة بعد التسليم: نجوم + كلمة + تعليق اختياري + إرسال.
 * لو اتقيّم قبل كده بيعرض التقييم بس (مفيش تعديل).
 */
export function RateBox({ bookingId, review, onDone }: { bookingId: string; review: MyReview | null; onDone: () => void }) {
  const { c } = useTheme();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState<MyReview | null>(null);
  const shown = review ?? sent;

  const box = [styles.box, { backgroundColor: c.accentSoft, borderColor: c.accentBorder }];

  if (shown) {
    return (
      <View style={box}>
        <Text style={[styles.title, { color: c.text }]}>{tr('تقييمك للمغسلة', 'Your rating')}</Text>
        <Stars value={shown.rating} size={20} />
        {shown.comment ? <Text style={[styles.comment, { color: c.textSecondary }]}>«{shown.comment}»</Text> : null}
        <Text style={[styles.hint, { color: c.textSecondary }]}>{tr('شكرًا! تقييمك بيساعد غيرك يختار.', 'Thanks! Your rating helps others choose.')}</Text>
      </View>
    );
  }

  const submit = async () => {
    if (!stars) return setErr(tr('اختار عدد النجوم', 'Pick the stars'));
    setErr('');
    setBusy(true);
    const e = await rateLaundry(bookingId, stars, comment);
    setBusy(false);
    if (e) return setErr(e);
    setSent({ rating: stars, comment: comment.trim() || null });
    onDone();
  };

  return (
    <View style={box}>
      <Text style={[styles.title, { color: c.text }]}>{tr('إيه رأيك في المغسلة؟', 'How was the laundry?')}</Text>
      <View style={styles.starsRow}>
        {[1, 2, 3, 4, 5].map((i) => (
          <Pressable key={i} onPress={() => setStars(i)} hitSlop={6} accessibilityRole="button" accessibilityLabel={tr(`${i} نجوم`, `${i} stars`)}>
            <Ionicons name={i <= stars ? 'star' : 'star-outline'} size={32} color={GOLD} />
          </Pressable>
        ))}
      </View>
      <Text style={[styles.word, { color: stars ? GOLD : c.textSecondary }]}>{stars ? tr(...WORDS[stars - 1]) : tr('اضغط على النجوم', 'Tap the stars')}</Text>
      <TextInput
        value={comment}
        onChangeText={setComment}
        placeholder={tr('اكتب رأيك (اختياري)…', 'Write a comment (optional)…')}
        placeholderTextColor={c.iconMuted}
        maxLength={500}
        multiline
        style={[styles.input, { color: c.text, backgroundColor: c.card, borderColor: c.accentBorder, textAlign: isRTL ? 'right' : 'left' }]}
      />
      {err ? <Text style={[styles.err, { color: c.dangerText }]}>{err}</Text> : null}
      <Pressable onPress={() => void submit()} disabled={busy} accessibilityRole="button" style={styles.btnWrap}>
        <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.btn}>
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.btnText}>{tr('ابعت التقييم', 'Send rating')}</Text>}
        </LinearGradient>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 18, borderWidth: 1, padding: 14, gap: 10, alignItems: 'center' },
  title: { fontFamily: fonts.bold, fontSize: 15 },
  starsRow: { flexDirection: 'row', gap: 8 },
  word: { fontFamily: fonts.semibold, fontSize: 13 },
  comment: { fontFamily: fonts.regular, fontSize: 13.5, textAlign: 'center' },
  hint: { fontFamily: fonts.regular, fontSize: 12 },
  input: { alignSelf: 'stretch', minHeight: 70, borderRadius: 14, borderWidth: 1, padding: 12, fontFamily: fonts.regular, fontSize: 14, textAlignVertical: 'top' },
  err: { fontFamily: fonts.semibold, fontSize: 12.5 },
  btnWrap: { alignSelf: 'stretch', borderRadius: 14, overflow: 'hidden' },
  btn: { height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
  btnText: { fontFamily: fonts.bold, fontSize: 15, color: '#FFFFFF' },
});
