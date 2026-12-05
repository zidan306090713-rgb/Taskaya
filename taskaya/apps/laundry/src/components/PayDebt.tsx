import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useUid } from '../lib/auth';
import { getMyPayments, getPayInfo, submitPayment, type PayMethod } from '../lib/data';
import { dateOnly, money, toNum } from '../lib/format';
import { useToast } from '../lib/toast';
import { Ico } from './Ico';
import { SkText } from './Skeleton';

const METHOD_AR: Record<PayMethod, string> = { vodafone_cash: 'فودافون كاش', instapay: 'انستاباي' };

export function useMyPayments() {
  const uid = useUid();
  return useQuery({ queryKey: ['payments', uid], queryFn: () => getMyPayments(uid!), enabled: !!uid, refetchOnWindowFocus: false });
}

// ===== صفحة السداد: رقم التحويل + المبلغ + صورة التحويل =====
export function PayDebt({ balance, onBack }: { balance: number; onBack: () => void }) {
  const uid = useUid();
  const qc = useQueryClient();
  const toast = useToast();
  const info = useQuery({ queryKey: ['pay-info'], queryFn: getPayInfo, staleTime: 5 * 60_000, refetchOnWindowFocus: false });
  const owed = Math.max(Math.round(balance * 100) / 100, 0);
  const [amount, setAmount] = useState(owed > 0 ? String(owed) : '');
  const [method, setMethod] = useState<PayMethod>('vodafone_cash');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const vf = info.data?.vodafoneCash?.trim() || null;
  const ip = info.data?.instapay?.trim() || null;
  useEffect(() => {
    if (!vf && ip) setMethod('instapay');
  }, [vf, ip]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return setErr('ارفع صورة (JPG أو PNG)');
    setErr('');
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };
  const copy = (t: string) => void navigator.clipboard?.writeText(t).then(() => toast('اتنسخ'));
  const n = toNum(amount);
  const partial = n > 0 && owed > 0 && n < owed - 0.004;

  const send = async () => {
    if (!uid || !file) return;
    if (!(n > 0)) return setErr('اكتب المبلغ اللي حوّلته');
    setErr('');
    setBusy(true);
    const e = await submitPayment(uid, { amount: n, method, file, note });
    setBusy(false);
    if (e) return setErr(e);
    void qc.invalidateQueries({ queryKey: ['payments', uid] });
    toast('طلب السداد اتبعت — هيتراجع ويتخصم من مديونيتك');
    onBack();
  };

  const methods: { k: PayMethod; value: string | null }[] = [
    { k: 'vodafone_cash', value: vf },
    { k: 'instapay', value: ip },
  ];

  return (
    <div className="page narrow pay">
      <div className="page-head">
        <div>
          <button className="pay-back" onClick={onBack}><Ico e="→" /> المحفظة</button>
          <h1>سداد المديونية</h1>
        </div>
      </div>

      <div className="wallet-hero pay-hero">
        <div className="wh-label"><Ico e="💰" /> المطلوب منك لتاسكاية</div>
        <div className="wh-num">{money(owed)}</div>
        <p className="wh-note">حوّل وارفع صورة التحويل.</p>
      </div>

      {/* 1) فين تحوّل */}
      <section className="card pay-card">
        <div className="pay-step"><span>١</span> حوّل على</div>
        {info.isPending ? (
          <div className="pay-methods" aria-busy="true">
            {[0, 1].map((i) => (
              <div key={i} className="pay-method sk-static">
                <span className="pm-logo sk" />
                <span className="pm-txt">
                  <b><SkText w={90} /></b>
                  <bdi><SkText w={130} /></bdi>
                </span>
              </div>
            ))}
          </div>
        ) : null}
        {!info.isPending && !vf && !ip ? (
          <div className="hint"><Ico e="ℹ" /><span>بيانات التحويل لسه ماتحطتش — كلّم فريق تاسكاية.</span></div>
        ) : null}
        <div className="pay-methods">
          {methods.filter((m) => m.value).map((m) => (
            <button key={m.k} className={`pay-method${method === m.k ? ' on' : ''}`} onClick={() => setMethod(m.k)} aria-pressed={method === m.k}>
              <span className={`pm-logo ${m.k}`}><Ico e={m.k === 'vodafone_cash' ? '📱' : '⚡'} /></span>
              <span className="pm-txt">
                <b>{METHOD_AR[m.k]}</b>
                <bdi dir="ltr">{m.value}</bdi>
              </span>
              <span className="pm-copy" role="button" tabIndex={0} title="نسخ" onClick={(e) => { e.stopPropagation(); copy(m.value!); }}>
                <Ico e="📄" />
              </span>
            </button>
          ))}
        </div>
        {info.data?.accountName ? <p className="muted small pay-owner"><Ico e="👤" /> باسم: <b>{info.data.accountName}</b></p> : null}
        {info.data?.note ? <p className="muted small">{info.data.note}</p> : null}
      </section>

      {/* 2) المبلغ */}
      <section className="card pay-card">
        <div className="pay-step"><span>٢</span> المبلغ اللي حوّلته</div>
        <label className="field total">
          <span>المبلغ (جنيه)</span>
          <input inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
        </label>
        {owed > 0 ? (
          <div className="chips">
            <button className={`chip pay-chip${Math.abs(n - owed) < 0.005 ? ' on' : ''}`} onClick={() => setAmount(String(owed))}>المديونية كلها · {money(owed)}</button>
          </div>
        ) : null}
        {partial ? <p className="muted small">سداد جزئي — هيفضل عليك {money(owed - n)} بعد المراجعة.</p> : null}
      </section>

      {/* 3) صورة التحويل */}
      <section className="card pay-card">
        <div className="pay-step"><span>٣</span> صورة التحويل</div>
        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <div
          className={`pay-drop${preview ? ' has' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => input.current?.click()}
          onKeyDown={(e) => { if (e.key === 'Enter') input.current?.click(); }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files?.[0]); }}
        >
          {preview ? (
            <>
              <img src={preview} alt="صورة التحويل" />
              <span className="pd-change"><Ico e="🔄" /> غيّر الصورة</span>
            </>
          ) : (
            <>
              <span className="pd-ic"><Ico e="📤" size={26} /></span>
              <b>دوس هنا وارفع صورة (سكرين شوت) التحويل</b>
              <span className="muted small">JPG أو PNG · لحد 5 ميجا</span>
            </>
          )}
        </div>
        <label className="field">
          <span>ملاحظة (اختياري)</span>
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلاً: رقم العملية أو الرقم اللي حوّلت منه" />
        </label>
      </section>

      {err ? <div className="alert"><Ico e="⚠" />{err}</div> : null}

      <div className="pay-foot">
        <button className="btn primary lg block" disabled={!file || busy} onClick={() => void send()}>
          {busy ? <><Ico e="⌛" className="spin" /> جاري الرفع…</> : file ? <><Ico e="📤" /> رفع المديونية{n > 0 ? ` · ${money(n)}` : ''}</> : 'ارفع صورة التحويل الأول'}
        </button>
      </div>
    </div>
  );
}

// ===== طلبات السداد في صفحة المحفظة =====
export function MyPayments() {
  const q = useMyPayments();
  const rows = q.data ?? [];
  if (!rows.length) return null;
  return (
    <section className="card pay-list">
      <div className="l-month"><b><Ico e="📤" /> طلبات السداد</b></div>
      {rows.map((r) => (
        <div key={r.id} className="l-row">
          <span className={`l-ic pay-${r.status}`}><Ico e={r.status === 'approved' ? '✓' : r.status === 'rejected' ? '🚫' : '⏳'} /></span>
          <div className="l-txt">
            <b>{METHOD_AR[r.method]} · {money(r.amount)}</b>
            <span className="muted small">
              {dateOnly(r.createdAt)}
              {r.status === 'rejected' && r.rejectReason ? ` · ${r.rejectReason}` : ''}
              {r.status === 'approved' && r.approvedAmount != null && r.approvedAmount !== r.amount ? ` · اتقبل ${money(r.approvedAmount)}` : ''}
            </span>
          </div>
          <span className={`pay-badge ${r.status}`}>{r.status === 'approved' ? 'اتقبل' : r.status === 'rejected' ? 'اترفض' : 'بيتراجع'}</span>
        </div>
      ))}
    </section>
  );
}
