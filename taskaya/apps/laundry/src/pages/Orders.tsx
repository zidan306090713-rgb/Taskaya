import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Ico } from '../components/Ico';
import { OrderPanel } from '../components/OrderPanel';
import { StatusBadge } from '../components/StatusBadge';
import { useUid } from '../lib/auth';
import { getOrders, type Order } from '../lib/data';
import { ago, dateTime, km, money } from '../lib/format';
import { statusOf, TABS, type TabKey } from '../lib/status';

const tm = (iso: string | null) => (iso ? new Date(iso).getTime() : Number.MAX_SAFE_INTEGER);
// الجديدة: الأقدم فوق (مستنية من بدري) · الشغالة: الأقرب ميعاد فوق · الباقي: الأحدث فوق
function sortFor(tab: TabKey) {
  if (tab === 'new') return (a: Order, b: Order) => tm(a.createdAt) - tm(b.createdAt);
  if (tab === 'active') return (a: Order, b: Order) => tm(a.scheduledAt) - tm(b.scheduledAt);
  return (a: Order, b: Order) => tm(b.createdAt) - tm(a.createdAt);
}

export default function Orders() {
  const uid = useUid();
  const [tab, setTab] = useState<TabKey>('new');
  const [openId, setOpenId] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['orders', uid], queryFn: getOrders, enabled: !!uid });
  const list = q.data ?? [];

  const counts = Object.fromEntries(TABS.map((t) => [t.key, list.filter((o) => statusOf(o.status).tab === t.key).length])) as Record<TabKey, number>;
  const shown = list.filter((o) => statusOf(o.status).tab === tab).sort(sortFor(tab));
  const open = list.find((o) => o.id === openId) ?? null;
  const cur = TABS.find((t) => t.key === tab)!;

  // بعد أي إجراء: نجيب الطلبات من جديد ونروح للتبويب اللي الطلب بقى فيه
  const afterAction = async () => {
    const r = await q.refetch();
    const o = r.data?.find((x) => x.id === openId);
    if (o) setTab(statusOf(o.status).tab);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>الطلبات</h1>
          <p className="muted">ابعت عروض الأسعار وتابع كل طلب لحد ما يتسلّم</p>
        </div>
        <button className="btn ghost" onClick={() => void q.refetch()} disabled={q.isFetching}>
          <Ico e="🔄" className={q.isFetching ? 'spin' : ''} />
          تحديث
        </button>
      </div>

      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={`tab${tab === t.key ? ' on' : ''}`} onClick={() => setTab(t.key)}>
            {t.ar}
            {counts[t.key] ? <span className={`count${t.key === 'new' ? ' hot' : ''}`}>{counts[t.key].toLocaleString('ar-EG')}</span> : null}
          </button>
        ))}
      </div>

      <div className={`orders${open ? ' has-open' : ''}`}>
        <div className="order-list">
          {q.isError ? (
            <div className="glass empty">
              <Ico e="⚠" size={28} />
              <b>معرفناش نجيب الطلبات</b>
              <button className="btn ghost" onClick={() => void q.refetch()}>حاول تاني</button>
            </div>
          ) : null}
          {q.isPending && !q.isError ? [0, 1, 2].map((i) => <div key={i} className="glass card-skel" />) : null}
          {!q.isPending && !q.isError && shown.length === 0 ? (
            <div className="glass empty">
              <Ico e="📥" size={28} />
              <b>{cur.empty}</b>
              <span className="muted small">أول ما يجيلك طلب هيظهر هنا — دوس "تحديث" عشان تشوف الجديد</span>
            </div>
          ) : null}
          {shown.map((o) => (
            <OrderCard key={o.id} o={o} selected={o.id === openId} onOpen={() => setOpenId(o.id)} />
          ))}
        </div>

        <div className="panel-wrap">
          {open ? (
            <OrderPanel key={open.id} o={open} onClose={() => setOpenId(null)} onDone={afterAction} />
          ) : (
            <div className="glass panel-empty">
              <Ico e="🧺" size={34} />
              <b>اختار طلب عشان تشوف تفاصيله</b>
              <span className="muted small">من هنا تبعت عرض السعر وتنقل الطلب لمرحلته الجاية</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function OrderCard({ o, selected, onOpen }: { o: Order; selected: boolean; onOpen: () => void }) {
  const isNew = statusOf(o.status).tab === 'new';
  return (
    <button className={`glass order-card${selected ? ' selected' : ''}`} onClick={onOpen}>
      <div className="oc-top">
        <span className="oc-num">#{o.number}</span>
        <StatusBadge status={o.status} />
      </div>
      <div className="oc-title">{o.serviceName ?? 'غسيل سجاد'}</div>
      <p className="oc-text">{o.requestText?.trim() || 'العميل ماكتبش تفاصيل'}</p>
      {o.quoteRejectReason && isNew ? <p className="oc-reject"><Ico e="⚠" /> العميل رفض العرض: {o.quoteRejectReason}</p> : null}
      <div className="oc-meta">
        <span>
          <Ico e={isNew ? '🕒' : '📅'} />
          {isNew ? ago(o.createdAt) : dateTime(o.scheduledAt ?? o.createdAt)}
        </span>
        {o.distanceKm != null && !o.accepted ? (
          <span>
            <Ico e="📍" />
            على بعد {km(o.distanceKm)}
          </span>
        ) : null}
        <span className={o.price == null ? 'oc-price muted' : 'oc-price'}>
          <Ico e="🏷" />
          {o.price == null ? (o.needsQuote ? 'محتاج عرض سعر' : '—') : money(o.price)}
        </span>
      </div>
    </button>
  );
}
