import { useQuery } from '@tanstack/react-query';
import { SkRows } from '../components/Skeleton';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import BookingDrawer from '../components/BookingDrawer';
import {
  fetchBookings, flowStep, FLOW, fmtDate, isLate, money, PERIODS, sinceText, stageFromParam, stageOf, STAGES, STATUS,
  type StageKey, type Status,
} from '../lib/bookings';

function Dots({ s }: { s: Status }) {
  const n = flowStep(s);
  if (n == null) return null;
  return (
    <span className="bk-dots" title={`${n} من ${FLOW.length}`}>
      {FLOW.map((f, i) => <i key={f} className={i < n ? 'on' : ''} />)}
    </span>
  );
}

export default function Bookings() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState<StageKey>(() => stageFromParam(params.get('tab')));
  const [days, setDays] = useState(30);
  const [laundry, setLaundry] = useState('');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, isLoading, error, dataUpdatedAt } = useQuery({
    queryKey: ['bookings', days],
    queryFn: () => fetchBookings(days),
    refetchInterval: 60_000,
  });

  const laundries = useMemo(() => {
    const m = new Map<string, string>();
    for (const b of data ?? []) if (b.provider_id && b.provider) m.set(b.provider_id, b.provider.business_name);
    return [...m].sort((a, b) => a[1].localeCompare(b[1], 'ar'));
  }, [data]);

  // بحث + مغسلة (قبل التاب عشان العدّادات)
  const base = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data ?? []).filter((b) => {
      if (laundry && b.provider_id !== laundry) return false;
      if (!s) return true;
      return (
        String(b.booking_number).includes(s) ||
        (b.customer?.full_name ?? '').toLowerCase().includes(s) ||
        (b.customer?.phone ?? '').includes(s) ||
        (b.provider?.business_name ?? '').toLowerCase().includes(s)
      );
    });
  }, [data, q, laundry]);

  const counts = useMemo(() => {
    const m: Partial<Record<StageKey, number>> = { all: base.length };
    for (const b of base) {
      const k = stageOf(b.status);
      m[k] = (m[k] ?? 0) + 1;
    }
    return m;
  }, [base]);

  const shown = tab === 'all' ? base : base.filter((b) => stageOf(b.status) === tab);
  const open = (data ?? []).find((b) => b.id === openId) ?? null;
  const now = dataUpdatedAt; // بيتحدث كل دقيقة مع الطلبات

  return (
    <>
      <h1 className="page-title">الطلبات</h1>

      <div className="toolbar bk-tools">
        <input
          className="inp search"
          placeholder="ابحث برقم الطلب، اسم العميل، الموبايل أو المغسلة"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select className="inp bk-sel" value={laundry} onChange={(e) => setLaundry(e.target.value)}>
          <option value="">كل المغاسل</option>
          {laundries.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <select className="inp bk-sel" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {PERIODS.map((p) => <option key={p.days} value={p.days}>{p.label}</option>)}
        </select>
      </div>

      <div className="tabs">
        {STAGES.map((g) => (
          <button key={g.key} className={`tab${tab === g.key ? ' on' : ''}`} onClick={() => setTab(g.key)}>
            {g.label} <span className="count">{counts[g.key] ?? 0}</span>
          </button>
        ))}
      </div>

      {error ? <div className="alert">تعذّر تحميل الطلبات: {(error as Error).message}</div> : null}

      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>#</th>
              <th>العميل</th>
              <th>الخدمة</th>
              <th>المغسلة</th>
              <th>الميعاد</th>
              <th>السعر</th>
              <th>الحالة</th>
              <th>من إمتى</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <SkRows cols={8} rows={8} />
            ) : shown.length === 0 ? (
              <tr><td colSpan={8} className="empty">مفيش طلبات هنا</td></tr>
            ) : (
              shown.map((b) => {
                const disc = Number(b.discount_amount ?? 0);
                return (
                  <tr key={b.id} onClick={() => setOpenId(b.id)}>
                    <td className="num">{b.booking_number}</td>
                    <td>
                      <div className="strong">{b.customer?.full_name || '—'}</div>
                      <div className="muted small" dir="ltr">{b.customer?.phone || ''}</div>
                    </td>
                    <td>{b.service?.name_ar || '—'}</td>
                    <td>{b.provider?.business_name || <span className="muted">ترشيح</span>}</td>
                    <td className="small">{fmtDate(b.scheduled_at)}</td>
                    <td>
                      <div className="num">{money(b.final_price ?? b.quoted_price)}</div>
                      {disc > 0 ? <div className="muted small">كوبون −{money(disc)}</div> : null}
                    </td>
                    <td>
                      <span className={`badge t-${STATUS[b.status].tone}`}>{STATUS[b.status].label}</span>
                      <Dots s={b.status} />
                    </td>
                    <td className="small">
                      <div className="muted">{sinceText(b.updated_at ?? b.created_at, now)}</div>
                      {isLate(b, now) ? <span className="badge t-red">متأخر</span> : null}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {open ? <BookingDrawer key={open.id} b={open} onClose={() => setOpenId(null)} /> : null}
    </>
  );
}
