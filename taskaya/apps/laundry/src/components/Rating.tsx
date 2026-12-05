import { Star } from 'lucide-react';
import { useState } from 'react';

const WORDS = ['وحش', 'مش أحسن حاجة', 'كويس', 'كويس جدًا', 'ممتاز'];

/** نجوم للعرض (مليانة لحد value) */
export function Stars({ value, size = 16 }: { value: number; size?: number }) {
  return (
    <span className="stars" aria-label={`${value} من 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} strokeWidth={1.75} fill={i <= Math.round(value) ? 'currentColor' : 'none'} aria-hidden="true" />
      ))}
    </span>
  );
}

/** تقييم العميل: متوسط من كل المغاسل — أو "عميل جديد" */
export function CustomerRatingChip({ avg, count }: { avg: number | null; count: number }) {
  if (!count || avg == null) return <span className="cr-chip new">عميل جديد</span>;
  return (
    <span className="cr-chip" title={`متوسط تقييم المغاسل للعميل ده من ${count.toLocaleString('ar-EG')} طلب`}>
      <Star size={13} strokeWidth={1.75} fill="currentColor" aria-hidden="true" />
      {avg.toLocaleString('ar-EG', { maximumFractionDigits: 1 })}
      <small>({count.toLocaleString('ar-EG')})</small>
    </span>
  );
}

/** فورم تقييم العميل بعد التسليم */
export function RateCustomerForm({ busy, onSubmit }: { busy: boolean; onSubmit: (rating: number, comment: string) => void }) {
  const [stars, setStars] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const shown = hover || stars;
  return (
    <div className="rate-form">
      <div className="rate-stars" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i}
            type="button"
            className={i <= shown ? 'on' : ''}
            onClick={() => setStars(i)}
            onMouseEnter={() => setHover(i)}
            aria-label={`${i} نجوم`}
            aria-pressed={i <= stars}
          >
            <Star size={28} strokeWidth={1.75} fill={i <= shown ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>
        ))}
        <span className="rate-word">{shown ? WORDS[shown - 1] : 'اختار النجوم'}</span>
      </div>
      <label className="field">
        <span>ملاحظة (اختياري — العميل مش هيشوفها)</span>
        <textarea rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="مثلاً: كان موجود في الميعاد ومحترم" />
      </label>
      <button className="btn primary" disabled={busy || !stars} onClick={() => onSubmit(stars, comment)}>
        {busy ? 'جاري الحفظ…' : 'احفظ التقييم'}
      </button>
    </div>
  );
}
