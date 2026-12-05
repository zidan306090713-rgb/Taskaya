import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SkText } from './Skeleton';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../lib/auth';
import { countPayRequests, fetchPayRequests, METHOD_AR, proofUrl, reviewPayment, type PayRequest } from '../lib/payments';
import { toNum } from '../lib/commission';
import { Ico } from './Ico';

const egp = (n: number) => `${n.toLocaleString('ar-EG', { maximumFractionDigits: 2 })} ج`;
const when = (iso: string) => new Date(iso).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// سطر في "محتاج تحرّك" بالرئيسية: طلبات سداد المغاسل المستنية مراجعة
export default function PaymentsNudge() {
  const allowed = useAuth().can('money');
  const [open, setOpen] = useState(false);
  const { data: n } = useQuery({ queryKey: ['pay-requests-count'], queryFn: countPayRequests, enabled: allowed });
  if (!allowed) return null;
  return (
    <>
      {n ? (
        <button className="sr-nudge pay-nudge" onClick={() => setOpen(true)}>
          <span className="sr-nudge-ic"><Ico e="💵" /></span>
          <span><b>{n} {n === 1 ? 'طلب سداد' : 'طلبات سداد'}</b> من المغاسل مستنية مراجعة</span>
          <span className="muted small">مراجعة ←</span>
        </button>
      ) : null}
      {open ? createPortal(<PaymentsReview onClose={() => setOpen(false)} />, document.body) : null}
    </>
  );
}

export function PaymentsReview({ onClose, startId }: { onClose: () => void; startId?: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['pay-requests'], queryFn: fetchPayRequests });
  const list = q.data ?? [];
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!startId || !q.data) return;
    const k = q.data.findIndex((r) => r.id === startId);
    if (k >= 0) setI(k);
  }, [startId, q.data]);
  const cur: PayRequest | undefined = list[Math.min(i, Math.max(list.length - 1, 0))];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const done = async () => {
    await qc.invalidateQueries();
    const r = await q.refetch();
    if (!(r.data ?? []).length) onClose();
  };

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <aside className="drawer small-modal pay-review" onClick={(e) => e.stopPropagation()}>
        <header className="drawer-head">
          <div>
            <div className="drawer-title">طلبات السداد</div>
            <div className="muted small">{list.length ? `${Math.min(i, list.length - 1) + 1} من ${list.length}` : ' '}</div>
          </div>
          {list.length > 1 ? (
            <div className="pr-nav">
              <button className="icon-btn" disabled={i <= 0} onClick={() => setI(i - 1)} aria-label="اللي قبله">‹</button>
              <button className="icon-btn" disabled={i >= list.length - 1} onClick={() => setI(i + 1)} aria-label="اللي بعده">›</button>
            </div>
          ) : null}
          <button className="icon-btn" onClick={onClose} aria-label="قفل"><Ico e="✕" /></button>
        </header>
        <div className="drawer-body single">
          {q.isLoading ? (
            <div className="pr-card" aria-busy="true">
              <div className="pr-head">
                <div className="pr-logo sk" />
                <div>
                  <b><SkText w={140} /></b>
                  <div className="muted small"><SkText w={170} /></div>
                </div>
              </div>
              <div className="pr-proof sk" />
              <div className="pr-nums">
                <div><span><SkText w={70} /></span><b><SkText w={90} /></b></div>
                <div><span><SkText w={70} /></span><b><SkText w={90} /></b></div>
              </div>
            </div>
          ) : null}
          {q.error ? <div className="alert">معرفناش نجيب الطلبات</div> : null}
          {!q.isLoading && !list.length ? <div className="muted">مفيش طلبات مستنية</div> : null}
          {cur ? <ReviewCard key={cur.id} r={cur} onDone={done} /> : null}
        </div>
      </aside>
    </div>
  );
}

function ReviewCard({ r, onDone }: { r: PayRequest; onDone: () => Promise<void> }) {
  const owed = Math.max(r.balance, 0);
  const [amount, setAmount] = useState(String(r.amount));
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const img = useQuery({ queryKey: ['pay-proof', r.proof_path], queryFn: () => proofUrl(r.proof_path), staleTime: 20 * 60_000 });
  const n = toNum(amount);
  const after = Math.round((owed - n) * 100) / 100;

  const act = useMutation({
    mutationFn: (approve: boolean) => reviewPayment(r.id, approve, approve ? n : null, approve ? null : reason.trim()),
    onSuccess: () => void onDone(),
    onError: (e) => setErr((e as Error).message),
  });

  return (
    <div className="pr-card">
      <div className="pr-head">
        <div className="pr-logo">{r.logo_url ? <img src={r.logo_url} alt="" /> : <Ico e="🧺" />}</div>
        <div>
          <b>{r.business_name}</b>
          <div className="muted small">{when(r.created_at)} · {METHOD_AR[r.method]}</div>
        </div>
      </div>

      <a className="pr-proof" href={img.data ?? undefined} target="_blank" rel="noreferrer">
        {img.data ? <img src={img.data} alt="صورة التحويل" /> : img.isLoading ? <span className="sk" style={{ alignSelf: 'stretch', justifySelf: 'stretch', minHeight: 160 }} /> : <span className="muted">الصورة مش متاحة</span>}
      </a>

      <div className="pr-nums">
        <div><span>المبلغ اللي كتبته المغسلة</span><b>{egp(r.amount)}</b></div>
        <div><span>مديونيتها دلوقتي</span><b>{egp(owed)}</b></div>
      </div>
      {r.note ? <div className="note">{r.note}</div> : null}

      {!rejecting ? (
        <>
          <label className="field">
            <span>المبلغ اللي هيتخصم من مديونيتها (حسب الصورة)</span>
            <input inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <div className="chips pr-chips">
            <button className={`chip${n === r.amount ? ' on' : ''}`} onClick={() => setAmount(String(r.amount))}>اللي كتبته · {egp(r.amount)}</button>
            {owed > 0 && owed !== r.amount ? (
              <button className={`chip${n === owed ? ' on' : ''}`} onClick={() => setAmount(String(owed))}>المديونية كلها · {egp(owed)}</button>
            ) : null}
          </div>
          {n > 0 ? (
            <div className={`pr-kind ${after <= 0 ? 'full' : 'part'}`}>
              {after <= 0 ? (
                <><b>سداد كلي</b> — المديونية هتبقى صفر{after < 0 ? ` (وليها ${egp(-after)} زيادة)` : ''}</>
              ) : (
                <><b>سداد جزئي</b> — هيفضل عليها {egp(after)}</>
              )}
            </div>
          ) : null}
        </>
      ) : (
        <label className="field">
          <span>سبب الرفض (المغسلة هتشوفه)</span>
          <input value={reason} autoFocus onChange={(e) => setReason(e.target.value)} placeholder="مثلاً: الصورة مش واضحة / المبلغ ماوصلش" />
        </label>
      )}

      {err ? <div className="alert">{err}</div> : null}

      <div className="actions">
        {!rejecting ? (
          <>
            <button className="btn btn-primary" disabled={act.isPending || !(n > 0)} onClick={() => { setErr(''); act.mutate(true); }}>
              <Ico e="✅" /> {act.isPending ? 'جاري…' : `قبول وخصم ${n > 0 ? egp(n) : ''}`}
            </button>
            <button className="btn btn-danger" disabled={act.isPending} onClick={() => { setErr(''); setRejecting(true); }}>
              <Ico e="🚫" /> رفض
            </button>
          </>
        ) : (
          <>
            <button className="btn btn-danger" disabled={act.isPending || !reason.trim()} onClick={() => { setErr(''); act.mutate(false); }}>
              {act.isPending ? 'جاري…' : 'تأكيد الرفض'}
            </button>
            <button className="btn btn-neutral" disabled={act.isPending} onClick={() => setRejecting(false)}>رجوع</button>
          </>
        )}
      </div>
    </div>
  );
}
