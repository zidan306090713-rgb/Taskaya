import { useQuery } from '@tanstack/react-query';
import { SkText } from './Skeleton';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { countPayRequests, fetchPayHistory, METHOD_AR } from '../lib/payments';
import { Ico } from './Ico';
import { PaymentsReview } from './PaymentsNudge';

const egp = (n: number) => `${n.toLocaleString('ar-EG', { maximumFractionDigits: 2 })} ج`;
const when = (iso: string) => new Date(iso).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const STATUS = { pending: 'مستني مراجعة', approved: 'اتقبل', rejected: 'اترفض' } as const;

// عدد الطلبات المستنية — جنب اسم التاب
export function PayCount() {
  const { data: n } = useQuery({ queryKey: ['pay-requests-count'], queryFn: countPayRequests });
  return n ? <span className="count-pill">{n}</span> : null;
}

// التسوية ← طلبات السداد: المستني فوق + القديم بحالته
export default function PaymentsTab() {
  const q = useQuery({ queryKey: ['pay-history'], queryFn: fetchPayHistory });
  const [openId, setOpenId] = useState<string | null>(null);
  const rows = q.data ?? [];
  const pending = rows.filter((r) => r.status === 'pending');
  const old = rows.filter((r) => r.status !== 'pending');

  return (
    <section className="panel pay-tab">
      {q.isLoading ? (
        [0, 1, 2, 3].map((i) => (
          <div key={i} className="pt-row sk-static" aria-busy="true">
            <span className="pt-ic sk" />
            <span className="pt-main">
              <b><SkText w={130 + (i % 2) * 40} /></b>
              <span className="muted small"><SkText w={160} /></span>
            </span>
            <b className="pt-amt"><SkText w={70} /></b>
          </div>
        ))
      ) : null}
      {q.error ? <div className="alert">معرفناش نجيب طلبات السداد</div> : null}
      {!q.isLoading && !rows.length ? <div className="muted">لسه مفيش طلبات سداد من المغاسل</div> : null}

      {pending.length ? <h3 className="pt-title"><Ico e="⏳" /> مستنية مراجعة <span className="count-pill">{pending.length}</span></h3> : null}
      {pending.map((r) => (
        <button key={r.id} className="pt-row pending" onClick={() => setOpenId(r.id)}>
          <span className="pt-ic"><Ico e="💵" /></span>
          <span className="pt-main">
            <b>{r.provider?.business_name ?? 'مغسلة'}</b>
            <span className="muted small">{when(r.created_at)} · {METHOD_AR[r.method]}</span>
          </span>
          <b className="pt-amt">{egp(r.amount)}</b>
          <span className="pt-go">مراجعة ←</span>
        </button>
      ))}

      {old.length ? <h3 className="pt-title"><Ico e="📋" /> اللي اتراجع</h3> : null}
      {old.map((r) => (
        <div key={r.id} className={`pt-row ${r.status}`}>
          <span className="pt-ic"><Ico e={r.status === 'approved' ? '✅' : '🚫'} /></span>
          <span className="pt-main">
            <b>{r.provider?.business_name ?? 'مغسلة'}</b>
            <span className="muted small">
              {when(r.created_at)} · {METHOD_AR[r.method]}
              {r.status === 'rejected' && r.reject_reason ? ` · ${r.reject_reason}` : ''}
              {r.status === 'approved' && r.approved_amount != null && r.approved_amount !== r.amount ? ` · كتبت ${egp(r.amount)}` : ''}
            </span>
          </span>
          <b className="pt-amt">{egp(r.status === 'approved' && r.approved_amount != null ? r.approved_amount : r.amount)}</b>
          <span className={`pt-badge ${r.status}`}>{STATUS[r.status]}</span>
        </div>
      ))}

      {openId ? createPortal(<PaymentsReview startId={openId} onClose={() => setOpenId(null)} />, document.body) : null}
    </section>
  );
}
