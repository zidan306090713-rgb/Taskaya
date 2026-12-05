import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Ico } from '../components/Ico';
import { SkText } from '../components/Skeleton';
import { OrderPanel } from '../components/OrderPanel';
import { StatusBadge } from '../components/StatusBadge';
import { useUid } from '../lib/auth';
import { setOrderStatus, type Order } from '../lib/data';
import { ago, dateTime, km, money } from '../lib/format';
import { useOrderSearch, useOrders } from '../lib/queries';
import { BOARD, NEXT, statusOf, TABS, type TabKey } from '../lib/status';
import { useToast } from '../lib/toast';

type View = 'list' | 'board';

const tm = (iso: string | null) => (iso ? new Date(iso).getTime() : Number.MAX_SAFE_INTEGER);
// الجديدة: الأقدم فوق (مستنية من بدري) · الشغالة: الأقرب ميعاد فوق · الباقي: الأحدث فوق
function sortFor(tab: TabKey) {
  if (tab === 'new') return (a: Order, b: Order) => tm(a.createdAt) - tm(b.createdAt);
  if (tab === 'active') return (a: Order, b: Order) => tm(a.scheduledAt) - tm(b.scheduledAt);
  return (a: Order, b: Order) => tm(b.createdAt) - tm(a.createdAt);
}

// بحث برقم الطلب أو اسم العميل أو كلامه أو العنوان (أرقام عربي وإنجليزي)
const norm = (s: string) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase().trim();
const matches = (o: Order, q: string) =>
  norm([`#${o.number}`, o.customerName, o.requestText, o.address, o.serviceName].filter(Boolean).join(' ')).includes(q);

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);

export default function Orders() {
  const uid = useUid();
  const qc = useQueryClient();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const q = useOrders();
  const list = q.data?.list ?? [];
  // "تحميل المزيد": طلبات منتهية أقدم (20 في المرة)
  const more = q.hasNextPage ? (
    <button className="btn ghost sm load-more" onClick={() => void q.fetchNextPage()} disabled={q.isFetchingNextPage}>
      {q.isFetchingNextPage ? <Ico e="⌛" className="spin" /> : <Ico e="⬇" />} تحميل المزيد
    </button>
  ) : null;

  const tab = (TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'new') as TabKey;
  const view = 'board' as View; // لوحة الشغل بس — القايمة بتظهر بس وقت البحث
  const openId = params.get('open');
  const quoteFirst = params.get('quote') === '1';

  const patch = (p: Record<string, string | null>) =>
    setParams(
      (cur) => {
        const n = new URLSearchParams(cur);
        for (const [k, v] of Object.entries(p)) {
          if (v == null) n.delete(k);
          else n.set(k, v);
        }
        return n;
      },
      { replace: true },
    );
  const setTab = (t: TabKey) => patch({ tab: t });
  const openOrder = (id: string, quote = false) => patch({ open: id, quote: quote ? '1' : null });
  const close = () => patch({ open: null, quote: null });

  const closedTotal = q.data?.stats?.closedCount ?? null; // العدد الحقيقي للمنتهي (047) — وإلا اللي متحمّل
  const counts = Object.fromEntries(TABS.map((t) => [t.key, list.filter((o) => statusOf(o.status).tab === t.key).length])) as Record<TabKey, number>;
  if (closedTotal != null) counts.done = closedTotal;
  const s = norm(search);
  // من حرفين: البحث على السيرفر في كل الطلبات (047)؛ قبلها أو لو السيرفر قديم: في اللي متحمّل بس
  const found = useOrderSearch(search);
  const remote = search.trim().length >= 2 && found.data ? found.data : null;
  const shown = s
    ? (remote ?? list.filter((o) => matches(o, s))).sort(sortFor('done'))
    : list.filter((o) => statusOf(o.status).tab === tab).sort(sortFor(tab));
  const open = list.find((o) => o.id === openId) ?? remote?.find((o) => o.id === openId) ?? null;
  const cur = TABS.find((t) => t.key === tab)!;

  // اختصارات: / للبحث · R للتحديث · Esc يقفل التفاصيل
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openId && !isTyping(e.target)) close();
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === 'r' || e.key === 'R' || e.key === 'ق') {
        void q.refetch();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // بعد أي إجراء في التفاصيل: نجيب الطلبات من جديد ونروح للتبويب اللي الطلب بقى فيه
  const afterAction = async () => {
    void qc.invalidateQueries({ queryKey: ['orders-search', uid] });
    const r = await q.refetch();
    const o = r.data?.list.find((x) => x.id === openId);
    if (o && view === 'list' && !s) setTab(statusOf(o.status).tab);
  };

  // نقل الطلب للمرحلة الجاية من الكارت على طول
  const quickNext = async (o: Order) => {
    const next = NEXT[o.status];
    if (!next || busyId) return;
    setBusyId(o.id);
    const err = await setOrderStatus(o.id, next.to);
    if (err) {
      setBusyId(null);
      toast(err, 'error');
      return;
    }
    void qc.invalidateQueries({ queryKey: ['ledger', uid] });
    await q.refetch();
    setBusyId(null);
    toast(`طلب #${o.number}: ${statusOf(next.to).ar}`);
  };

  const cardProps = (o: Order) => ({
    o,
    selected: o.id === openId,
    busy: busyId === o.id,
    onOpen: () => openOrder(o.id),
    onQuote: () => openOrder(o.id, true),
    onNext: () => void quickNext(o),
  });

  return (
    <div className="page wide">
      <div className="page-head">
        <div>
          <p className="eyebrow">
            {counts.new ? `${counts.new.toLocaleString('ar-EG')} جديد · ` : ''}
            {counts.active.toLocaleString('ar-EG')} شغال
          </p>
          <h1>الطلبات</h1>
        </div>
        <div className="head-actions">
          <button className="btn ghost" onClick={() => void q.refetch()} disabled={q.isFetching} title="تحديث (R)">
            <Ico e="🔄" className={q.isFetching ? 'spin' : ''} /> تحديث
          </button>
        </div>
      </div>

      <div className="toolbar">
        <label className="search">
          <Ico e="🔍" />
          <input
            ref={searchRef}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setSearch('');
                e.currentTarget.blur();
              }
            }}
            placeholder="دوّر برقم الطلب أو اسم العميل أو العنوان…"
          />
          {search ? (
            <button className="search-x" onClick={() => setSearch('')} aria-label="مسح البحث"><Ico e="✕" /></button>
          ) : (
            <kbd>/</kbd>
          )}
        </label>
        {view === 'list' && !s ? (
          <div className="tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t.key} role="tab" aria-selected={tab === t.key} className={`tab${tab === t.key ? ' on' : ''}`} onClick={() => setTab(t.key)}>
                {t.ar}
                {counts[t.key] ? <span className={`count${t.key === 'new' ? ' hot' : ''}`}>{counts[t.key].toLocaleString('ar-EG')}</span> : null}
              </button>
            ))}
          </div>
        ) : null}
        {s ? <span className="muted small">{shown.length.toLocaleString('ar-EG')} نتيجة في كل الطلبات</span> : null}
      </div>

      {q.isError ? (
        <div className="card empty">
          <Ico e="⚠" size={28} />
          <b>معرفناش نجيب الطلبات</b>
          <button className="btn ghost" onClick={() => void q.refetch()}>حاول تاني</button>
        </div>
      ) : null}

      {view === 'board' && !s ? (
        <div className="board">
          {BOARD.map((col) => {
            const items = list.filter((o) => col.statuses.includes(o.status)).sort(sortFor(col.key === 'new' ? 'new' : col.key === 'done' ? 'done' : 'active'));
            const color = statusOf(col.statuses[0]).color;
            return (
              <section key={col.key} className="col" style={{ '--c': color } as CSSProperties}>
                <div className="col-head">
                  <i />
                  <b>{col.ar}</b>
                  <span className="count">{q.isPending ? <SkText w={10} /> : (col.key === 'done' && closedTotal != null ? closedTotal : items.length).toLocaleString('ar-EG')}</span>
                </div>
                <div className="col-body">
                  {q.isPending && !q.isError ? [0, 1, 2].map((i) => <OrderCardSkeleton key={i} compact />) : null}
                  {!q.isPending && !items.length ? <div className="col-empty">لا يوجد</div> : null}
                  {items.map((o) => (
                    <OrderCard key={o.id} compact {...cardProps(o)} />
                  ))}
                  {col.key === 'done' ? more : null}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="order-list">
          {q.isPending && !q.isError ? [0, 1, 2, 3].map((i) => <OrderCardSkeleton key={i} />) : null}
          {!q.isPending && !q.isError && shown.length === 0 ? (
            <div className="card empty">
              <span className="empty-ic"><Ico e={s ? '🔍' : '📥'} size={26} /></span>
              <b>{s ? 'مفيش طلب بالكلام ده' : cur.empty}</b>
              <span className="muted small">{s ? 'جرّب رقم الطلب من غير #' : 'أول ما يجيلك طلب هيظهر هنا — دوس "تحديث" أو حرف R'}</span>
            </div>
          ) : null}
          {shown.map((o) => (
            <OrderCard key={o.id} {...cardProps(o)} />
          ))}
          {(s && !remote) || (!s && tab === 'done') ? more : null}
        </div>
      )}

      {open ? (
        <>
          <div className="scrim" onClick={close} />
          <OrderPanel key={open.id + (quoteFirst ? 'q' : '')} o={open} initialMode={quoteFirst ? 'quote' : null} onClose={close} onDone={afterAction} />
        </>
      ) : null}
    </div>
  );
}

// هيكل كارت الطلب: نفس الكارت والسطور والفوتر لحد ما الطلبات توصل
function OrderCardSkeleton({ compact }: { compact?: boolean }) {
  return (
    <div className={`card order-card sk-static${compact ? ' compact' : ''}`} aria-busy="true">
      <div className="oc-top">
        <span className="oc-num"><SkText w={40} /></span>
        {compact ? <span className="oc-when"><SkText w={56} /></span> : <span className="sk" style={{ width: 84, height: 24, borderRadius: 999 }} />}
      </div>
      <div className="oc-title"><SkText w="55%" /></div>
      <p className="oc-text">
        <SkText w="92%" />
        <br />
        <SkText w="60%" />
      </p>
      <div className="oc-foot">
        <div className="oc-meta">
          <span><SkText w={70} /></span>
          <span><SkText w={50} /></span>
        </div>
        <span className="sk" style={{ width: compact ? 82 : 110, height: 32, borderRadius: 10, flexShrink: 0 }} />
      </div>
    </div>
  );
}

type CardProps = { o: Order; selected: boolean; busy: boolean; compact?: boolean; onOpen: () => void; onQuote: () => void; onNext: () => void };

function OrderCard({ o, selected, busy, compact, onOpen, onQuote, onNext }: CardProps) {
  const st = statusOf(o.status);
  const isNew = st.tab === 'new';
  const next = NEXT[o.status];
  const first = o.customerName?.trim().split(/\s+/)[0] ?? 'عميل';
  const stop = (fn: () => void) => (e: MouseEvent) => {
    e.stopPropagation();
    fn();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      className={`card order-card${selected ? ' selected' : ''}${compact ? ' compact' : ''}${isNew ? ' is-new' : ''}`}
      style={{ '--c': st.color } as CSSProperties}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) onOpen();
      }}
    >
      <div className="oc-top">
        <span className="oc-num">#{o.number}</span>
        {compact ? <span className="oc-when">{isNew ? ago(o.createdAt) : dateTime(o.scheduledAt ?? o.createdAt)}</span> : <StatusBadge status={o.status} />}
      </div>
      <div className="oc-title">
        {o.accepted && o.customerName ? o.customerName : first}
        {!compact ? <span className="oc-svc"> · {o.serviceName ?? 'غسيل سجاد'}</span> : null}
      </div>
      <p className="oc-text">{o.requestText?.trim() || 'العميل ماكتبش تفاصيل'}</p>
      {o.quoteRejectReason && isNew ? (
        <p className="oc-reject"><Ico e="⚠" /> رفض العرض: {o.quoteRejectReason}</p>
      ) : null}

      <div className="oc-foot">
        <div className="oc-meta">
          {!compact ? (
            <span>
              <Ico e={isNew ? '🕒' : '📅'} />
              {isNew ? ago(o.createdAt) : dateTime(o.scheduledAt ?? o.createdAt)}
            </span>
          ) : null}
          {o.distanceKm != null && !o.accepted ? (
            <span><Ico e="📍" />{km(o.distanceKm)}</span>
          ) : null}
          <span className={o.price == null ? 'oc-price muted' : 'oc-price'}>
            {o.price == null ? 'من غير سعر' : o.discount > 0 ? (
              <>
                <s>{money(o.price)}</s>
                {money(Math.max(o.price - o.discount, 0))}
                <span className="oc-coupon" title="العميل استخدم كوبون — تاسكاية بتعوّضك الفرق">كوبون</span>
              </>
            ) : money(o.price)}
          </span>
          {o.status === 'completed' && o.myRating == null ? <span className="oc-rate" title="افتح الطلب وقيّم العميل">قيّم العميل</span> : null}
        </div>
        {isNew ? (
          <button className="quick primary" onClick={stop(onQuote)}>
            <Ico e="🏷" /> {o.quoteRejectReason ? 'عرض جديد' : 'ابعت عرض'}
          </button>
        ) : next ? (
          <button className="quick" onClick={stop(onNext)} disabled={busy} title={next.label}>
            {busy ? <Ico e="⌛" className="spin" /> : <Ico e="✓" />}
            {compact ? 'اللي بعده' : next.label}
          </button>
        ) : null}
      </div>
    </div>
  );
}
