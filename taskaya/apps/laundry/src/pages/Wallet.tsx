import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MyPayments, PayDebt } from '../components/PayDebt';
import { Ico } from '../components/Ico';
import { SkText } from '../components/Skeleton';
import type { LedgerRow } from '../lib/data';
import { dateOnly, money } from '../lib/format';
import { useLedger } from '../lib/queries';

// نفس كلام محفظة التطبيق (pro/wallet)
const KIND: Record<string, { ar: string; e: string }> = {
  commission: { ar: 'عمولة طلب', e: '🧾' },
  online_earning: { ar: 'مستحقاتك من طلب أونلاين', e: '💵' },
  settlement: { ar: 'سدّدت لتاسكاية', e: '⬆' },
  payout: { ar: 'تاسكاية حوّلتلك', e: '⬇' },
  adjustment: { ar: 'تسوية', e: '⇄' },
  coupon_credit: { ar: 'تعويض كوبون من تاسكاية', e: '🏷' },
};

type Filter = 'all' | 'commission' | 'paid' | 'other';
const FILTERS: { key: Filter; ar: string; test: (r: LedgerRow) => boolean }[] = [
  { key: 'all', ar: 'الكل', test: () => true },
  { key: 'commission', ar: 'عمولات', test: (r) => r.kind === 'commission' },
  { key: 'paid', ar: 'تسديدات وتحويلات', test: (r) => r.kind === 'settlement' || r.kind === 'payout' },
  { key: 'other', ar: 'تسويات', test: (r) => r.kind === 'adjustment' || r.kind === 'online_earning' || r.kind === 'coupon_credit' },
];

const monthKey = (iso: string) => new Date(iso).toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' });

export default function WalletPage() {
  const q = useLedger();
  const [filter, setFilter] = useState<Filter>('all');
  const [params, setParams] = useSearchParams();
  const rows = q.data ?? [];
  // موجب = على المغسلة لتاسكاية · سالب = ليها عند تاسكاية
  const balance = rows.reduce((a, r) => a + r.amount, 0);
  const owes = balance > 0.004;
  const credit = balance < -0.004;
  const now = new Date();
  const thisMonth = rows.filter((r) => {
    const d = new Date(r.createdAt);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });
  const monthCommission = thisMonth.filter((r) => r.kind === 'commission').reduce((a, r) => a + r.amount, 0);
  const paidTotal = rows.filter((r) => r.kind === 'settlement').reduce((a, r) => a + Math.abs(r.amount), 0);
  const lastPaid = rows.find((r) => r.kind === 'settlement');

  const shown = rows.filter(FILTERS.find((f) => f.key === filter)!.test);
  const groups: { month: string; items: LedgerRow[] }[] = [];
  for (const r of shown) {
    const m = monthKey(r.createdAt);
    const g = groups[groups.length - 1];
    if (g && g.month === m) g.items.push(r);
    else groups.push({ month: m, items: [r] });
  }

  if (params.get('pay') === '1') return <PayDebt balance={balance} onBack={() => setParams({})} />;

  return (
    <div className="page narrow">
      <div className="page-head">
        <div>
          <p className="eyebrow">حسابك مع تاسكاية</p>
          <h1>المحفظة</h1>
        </div>
        <div className="head-actions">
          <button className="btn ghost" onClick={() => void q.refetch()} disabled={q.isFetching}>
            <Ico e="🔄" className={q.isFetching ? 'spin' : ''} /> تحديث
          </button>
        </div>
      </div>

      <div className="wallet-hero">
        <div className="wh-label">
          <Ico e="💰" /> {owes ? 'المطلوب منك لتاسكاية' : credit ? 'ليك عند تاسكاية' : 'رصيدك'}
        </div>
        <div className="wh-num">{q.isPending ? <SkText w={170} /> : money(Math.abs(balance))}</div>
        {q.isPending ? <p className="wh-note"><SkText w={180} /></p> : !owes ? <p className="wh-note">مفيش عليك أي مبالغ دلوقتي.</p> : null}
        {owes ? (
          <button className="wh-pay" onClick={() => setParams({ pay: '1' })}>
            <Ico e="📤" /> سدّد المديونية
          </button>
        ) : null}
        <div className="wh-stats">
          <div><span>عمولات الشهر ده</span><b>{q.isPending ? <SkText w={80} /> : money(monthCommission)}</b></div>
          <div><span>إجمالي اللي سدّدته</span><b>{q.isPending ? <SkText w={80} /> : money(paidTotal)}</b></div>
          <div><span>آخر تسديد</span><b>{q.isPending ? <SkText w={80} /> : lastPaid ? dateOnly(lastPaid.createdAt) : '—'}</b></div>
        </div>
      </div>

      <MyPayments />

      <div className="section-row">
        <h2 className="section-title"><Ico e="🧾" /> كشف الحساب</h2>
        <div className="tabs">
          {FILTERS.map((f) => (
            <button key={f.key} className={`tab sm${filter === f.key ? ' on' : ''}`} onClick={() => setFilter(f.key)}>{f.ar}</button>
          ))}
        </div>
      </div>

      {q.isError ? (
        <div className="card empty">
          <Ico e="⚠" size={28} />
          <b>معرفناش نجيب كشف الحساب</b>
          <button className="btn ghost" onClick={() => void q.refetch()}>حاول تاني</button>
        </div>
      ) : null}
      {q.isPending && !q.isError ? (
        <section className="card ledger" aria-busy="true">
          <div className="l-month">
            <b><SkText w={90} /></b>
            <span className="muted small"><SkText w={44} /></span>
          </div>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="l-row">
              <span className="l-ic sk" />
              <div className="l-txt">
                <b><SkText w={`${50 - (i % 3) * 8}%`} /></b>
                <span className="muted small"><SkText w={110} /></span>
              </div>
              <span className="l-amt"><SkText w={70} /></span>
            </div>
          ))}
        </section>
      ) : null}
      {!q.isPending && !q.isError && shown.length === 0 ? (
        <div className="card empty">
          <span className="empty-ic"><Ico e="🧾" size={26} /></span>
          <b>{rows.length ? 'مفيش حركات من النوع ده' : 'لسه مفيش حركات'}</b>
        </div>
      ) : null}

      {groups.map((g) => (
        <section key={g.month} className="card ledger">
          <div className="l-month">
            <b>{g.month}</b>
            <span className="muted small">{g.items.length.toLocaleString('ar-EG')} حركة</span>
          </div>
          {g.items.map((r) => {
            const k = KIND[r.kind] ?? { ar: r.kind, e: '⇄' };
            return (
              <div key={r.id} className="l-row">
                <span className={`l-ic${r.amount > 0 ? ' debt' : ' credit'}`}><Ico e={k.e} /></span>
                <div className="l-txt">
                  <b>{k.ar}{r.orderNumber ? <span className="muted"> · طلب #{r.orderNumber}</span> : null}</b>
                  <span className="muted small">
                    {dateOnly(r.createdAt)}
                    {r.note ? ` · ${r.note}` : ''}
                  </span>
                </div>
                <span className={r.amount > 0 ? 'l-amt debt' : 'l-amt credit'}>
                  {r.amount > 0 ? '+' : '−'} {money(Math.abs(r.amount))}
                </span>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
