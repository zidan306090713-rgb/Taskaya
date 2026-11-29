import { useQuery } from '@tanstack/react-query';
import { Ico } from '../components/Ico';
import { useUid } from '../lib/auth';
import { getLedger } from '../lib/data';
import { dateOnly, money } from '../lib/format';

// نفس كلام محفظة التطبيق (pro/wallet)
const KIND: Record<string, { ar: string; e: string }> = {
  commission: { ar: 'عمولة طلب كاش', e: '🧾' },
  online_earning: { ar: 'مستحقاتك من طلب أونلاين', e: '💵' },
  settlement: { ar: 'سدّدت لتاسكاية', e: '⬆' },
  payout: { ar: 'تاسكاية حوّلتلك', e: '⬇' },
  adjustment: { ar: 'تسوية', e: '⇄' },
};

export default function WalletPage() {
  const uid = useUid();
  const q = useQuery({ queryKey: ['ledger', uid], queryFn: () => getLedger(uid), enabled: !!uid });
  const rows = q.data ?? [];
  // موجب = على المغسلة لتاسكاية · سالب = ليها عند تاسكاية
  const balance = rows.reduce((a, r) => a + r.amount, 0);
  const owes = balance > 0.004;
  const credit = balance < -0.004;

  return (
    <div className="page narrow">
      <div className="page-head">
        <div>
          <h1>المحفظة</h1>
          <p className="muted">حسابك مع تاسكاية</p>
        </div>
        <button className="btn ghost" onClick={() => void q.refetch()} disabled={q.isFetching}>
          <Ico e="🔄" className={q.isFetching ? 'spin' : ''} />
          تحديث
        </button>
      </div>

      <div className={`glass balance${owes ? ' owes' : ''}`}>
        <div className="bal-label">
          <span className="bal-ic"><Ico e="💰" /></span>
          {owes ? 'عليك لتاسكاية' : credit ? 'ليك عند تاسكاية' : 'رصيدك'}
        </div>
        <div className="bal-num">{q.isPending ? '…' : money(Math.abs(balance))}</div>
        <p className="muted small">
          الطلبات الكاش بتتسجل عليك عمولتها، والأونلاين بيتسجل ليك صافيها — وأي مديونية بتتخصم من مستحقاتك.
        </p>
      </div>

      <div className="section-title">
        <Ico e="🧾" /> كشف الحساب
        {rows.length ? <span className="count">{rows.length.toLocaleString('ar-EG')}</span> : null}
      </div>

      {q.isError ? (
        <div className="glass empty">
          <Ico e="⚠" size={28} />
          <b>معرفناش نجيب كشف الحساب</b>
          <button className="btn ghost" onClick={() => void q.refetch()}>حاول تاني</button>
        </div>
      ) : null}
      {q.isPending && !q.isError ? <div className="glass card-skel" /> : null}
      {!q.isPending && !q.isError && rows.length === 0 ? (
        <div className="glass empty">
          <Ico e="🧾" size={28} />
          <b>لسه مفيش حركات</b>
        </div>
      ) : null}
      {rows.length ? (
        <div className="glass ledger">
          {rows.map((r) => {
            const k = KIND[r.kind] ?? { ar: r.kind, e: '⇄' };
            return (
              <div key={r.id} className="l-row">
                <span className="l-ic"><Ico e={k.e} /></span>
                <div className="l-txt">
                  <b>{k.ar}</b>
                  <span className="muted small">
                    {dateOnly(r.createdAt)}
                    {r.orderNumber ? ` · طلب #${r.orderNumber}` : ''}
                    {r.note ? ` · ${r.note}` : ''}
                  </span>
                </div>
                <span className={r.amount > 0 ? 'l-amt debt' : 'l-amt credit'}>
                  {r.amount > 0 ? '+' : '−'} {money(Math.abs(r.amount))}
                </span>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
