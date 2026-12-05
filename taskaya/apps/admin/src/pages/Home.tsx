import { Ico } from '../components/Ico';
import { MiniRowsSkeleton, SkText } from '../components/Skeleton';
import ServiceRequestsNudge from '../components/ServiceRequestsNudge';
import PaymentsNudge from '../components/PaymentsNudge';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import BookingDrawer from '../components/BookingDrawer';
import { useAuth } from '../lib/auth';
import { fetchBooking, money, STATUS, type Status } from '../lib/bookings';
import { fetchDashboard, LATE_QUOTE_HOURS, type DayPoint, type Need, type QuoteWait, type TopLaundry } from '../lib/dashboard';

const nf = new Intl.NumberFormat('en-US');
const fullDate = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', numberingSystem: 'latn' });
const shortDay = new Intl.DateTimeFormat('ar-EG', { weekday: 'short', day: 'numeric', month: 'short', numberingSystem: 'latn' });

const greeting = () => (new Date().getHours() < 12 ? 'صباح الخير' : 'مساء الخير');

// مدة بالعربي: "5 دقايق" / "ساعتين" / "3 أيام"
function span(mins: number) {
  const m = Math.max(1, Math.round(mins));
  if (m < 60) return `${m} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? 'ساعة' : h === 2 ? 'ساعتين' : `${h} ساعات`;
  const d = Math.round(h / 24);
  return d === 1 ? 'يوم' : d === 2 ? 'يومين' : `${d} أيام`;
}
const minsSince = (ts?: string | null) => (ts ? (Date.now() - new Date(ts).getTime()) / 60000 : 0);
const since = (ts?: string | null) => (ts ? span(minsSince(ts)) : '');

// نسبة التغيير عن الفترة اللي قبلها (null = مفيش فترة قبلها نقارن بيها)
function pct(cur: number, prev: number): number | null {
  if (!prev) return null;
  return Math.round(((cur - prev) / prev) * 100);
}

function Spark({ values }: { values: number[] }) {
  if (values.length < 2 || values.every((v) => v === 0)) return null;
  const max = Math.max(1, ...values);
  const w = 100;
  const h = 30;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - (v / max) * (h - 4) - 2}`).join(' ');
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <polyline points={`0,${h} ${pts} ${w},${h}`} className="spark-fill" />
      <polyline points={pts} className="spark-line" />
    </svg>
  );
}

function Kpi(props: {
  icon: string;
  label: string;
  value: ReactNode;
  change?: number | null;
  sub?: ReactNode;
  spark?: number[];
  to?: string;
  section?: 'bookings' | 'money';
  hot?: boolean;
}) {
  const nav = useNavigate();
  const { icon, label, value, change, sub, spark, hot } = props;
  const allowed = useAuth().can(props.section ?? 'bookings');
  const to = allowed ? props.to : undefined;
  return (
    <button className={`kpi${hot ? ' hot' : ''}${to ? '' : ' static'}`} onClick={to ? () => nav(to) : undefined} tabIndex={to ? 0 : -1}>
      <div className="kpi-top">
        <span className="kpi-icon"><Ico e={icon} /></span>
        {to ? <span className="kpi-go" aria-hidden="true">‹</span> : null}
      </div>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-foot">
        {change != null ? (
          <span className={`delta ${change >= 0 ? 'up' : 'down'}`}>
            {change >= 0 ? '▲' : '▼'} {Math.abs(change)}%
          </span>
        ) : null}
        {sub ? <span className="muted small">{sub}</span> : null}
      </div>
      {spark ? <Spark values={spark} /> : null}
    </button>
  );
}

function BarChart({ data }: { data: DayPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => Math.max(d.created, d.completed)));
  const step = data.length > 14 ? 5 : 1;
  return (
    <div className="chart">
      <div className="chart-bars">
        {data.map((d, i) => (
          <div
            key={d.day}
            className={`chart-col${hover === i ? ' on' : ''}`}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            onClick={() => setHover(hover === i ? null : i)}
          >
            {hover === i ? (
              <div className="chart-tip">
                <b>{shortDay.format(new Date(d.day))}</b>
                <span><i className="lg a" /> جديدة: {d.created}</span>
                <span><i className="lg b" /> اتسلّمت: {d.completed}</span>
                {d.revenue ? <span><Ico e="💰" /> {money(d.revenue)}</span> : null}
              </div>
            ) : null}
            <div className="chart-pair">
              <span className="bar a" style={{ height: `${(d.created / max) * 100}%` }} />
              <span className="bar b" style={{ height: `${(d.completed / max) * 100}%` }} />
            </div>
            <span className="chart-x">{i % step === 0 || i === data.length - 1 ? new Date(d.day).getDate() : ''}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// هيكل الرسم لحد ما الأرقام توصل: نفس الأعمدة والارتفاع
const SK_H = [40, 65, 30, 80, 55, 70, 45];
function ChartSkeleton({ n }: { n: number }) {
  return (
    <div className="chart chart-skel" aria-busy="true">
      <div className="chart-bars">
        {Array.from({ length: n }, (_, i) => (
          <div key={i} className="chart-col">
            <div className="chart-pair">
              <span className="bar a" style={{ height: `${SK_H[i % 7]}%` }} />
              <span className="bar b" style={{ height: `${SK_H[(i + 3) % 7] * 0.6}%` }} />
            </div>
            <span className="chart-x" />
          </div>
        ))}
      </div>
    </div>
  );
}

// (1) طلب مستني عرض سعر
function QuoteRow({ q, onOpen }: { q: QuoteWait; onOpen: () => void }) {
  const late = minsSince(q.since) >= LATE_QUOTE_HOURS * 60;
  return (
    <button className={`mini-row q-row${late ? ' late' : ''}`} onClick={onOpen}>
      <span className="q-ic"><Ico e={late ? '⚠' : '⏳'} /></span>
      <div className="mini-body">
        <div className="mini-top">
          <b>#{q.booking_number} · {q.laundry || '—'}</b>
          <span className={`badge ${late ? 't-red' : 't-amber'}`}>مستني {since(q.since)}</span>
        </div>
        <div className="muted small q-sub">
          {q.customer || 'عميل'}{q.details ? ` · ${q.details}` : ''}
        </div>
      </div>
      <span className="mini-go" aria-hidden="true">‹</span>
    </button>
  );
}

// (2) حاجة محتاج الأدمن يتحرك فيها
const NEED_ICON: Record<Need['kind'], string> = {
  quote_wait: '💬',
  stuck: '🚧',
  bad_review: '★',
  debt: '💰',
  no_location: '📍',
};

function needText(n: Need): { title: string; sub: string } {
  const num = n.booking_number != null ? `#${n.booking_number} · ` : '';
  switch (n.kind) {
    case 'quote_wait':
      return { title: `${num}العرض عند العميل من ${since(n.since)}`, sub: `${n.laundry ?? '—'} · ${n.sub ?? 'عميل'} مردّش` };
    case 'stuck':
      return {
        title: `${num}واقف في «${STATUS[n.status as Status]?.label ?? n.status}» من ${since(n.since)}`,
        sub: `${n.laundry ?? '—'} · ${n.sub ?? 'عميل'}`,
      };
    case 'bad_review':
      return { title: `${num}تقييم ${n.status} من 5 لـ ${n.laundry ?? '—'}`, sub: n.sub ? `«${n.sub}»` : 'من غير تعليق' };
    case 'debt':
      return { title: `${n.laundry ?? '—'} عليها ${money(n.amount ?? 0)}`, sub: 'مديونية عالية — تابع السداد' };
    case 'no_location':
      return { title: `${n.laundry ?? '—'} من غير موقع`, sub: 'العملاء القريبين مش هيلاقوها — حدّد مكانها على الخريطة' };
  }
}

function NeedRow({ n, onOpen }: { n: Need; onOpen?: () => void }) {
  const t = needText(n);
  return (
    <button className={`mini-row need-row k-${n.kind}${onOpen ? '' : ' static'}`} onClick={onOpen} disabled={!onOpen}>
      <span className="need-ic"><Ico e={NEED_ICON[n.kind]} /></span>
      <div className="mini-body">
        <div className="mini-top"><b>{t.title}</b></div>
        <div className="muted small q-sub">{t.sub}</div>
      </div>
      {onOpen ? <span className="mini-go" aria-hidden="true">‹</span> : null}
    </button>
  );
}

// (3) أحسن المغاسل
function LaundryLogo({ l }: { l: TopLaundry }) {
  if (l.logo_url) return <img className="plogo" src={l.logo_url} alt="" style={{ width: 42, height: 42 }} />;
  return (
    <div className="plogo plogo-letter" style={{ width: 42, height: 42, fontSize: 18 }}>
      {l.name.trim().replace(/^ال/, '').charAt(0)}
    </div>
  );
}

function TopRow({ l, i, onOpen }: { l: TopLaundry; i: number; onOpen?: () => void }) {
  const rating = Number(l.rating_avg) || 0;
  const bits = [
    `${nf.format(l.orders)} طلب`,
    `${nf.format(l.delivered)} اتسلّم`,
    l.cancelled ? `${nf.format(l.cancelled)} ملغي` : '',
    l.reply_min != null ? `بتبعت العرض في ${span(l.reply_min)}` : '',
  ].filter(Boolean);
  return (
    <button className={`top-l${onOpen ? '' : ' static'}`} onClick={onOpen} disabled={!onOpen}>
      <span className={`rank-n r${i + 1}`}>{i + 1}</span>
      <LaundryLogo l={l} />
      <div className="mini-body">
        <div className="mini-top">
          <b>{l.name}</b>
          {l.revenue != null ? <span className="num small">{money(l.revenue)}</span> : null}
        </div>
        <div className="top-stars">
          <Ico e="★" />
          <b>{rating ? rating.toFixed(1) : '—'}</b>
          <span className="muted small">({nf.format(l.rating_count)} تقييم)</span>
        </div>
        <div className="muted small">{bits.join(' · ')}</div>
      </div>
    </button>
  );
}

export default function Home() {
  const { admin, can } = useAuth();
  const showMoney = can('money');
  const nav = useNavigate();
  const [days, setDays] = useState<7 | 30>(7);
  const [openId, setOpenId] = useState<string | null>(null);
  // المفتاح بيبدأ بـ 'stats' عشان أي تعديل في طلب يحدّث الرئيسية لوحده
  const { data, isLoading, error } = useQuery({ queryKey: ['stats', days], queryFn: () => fetchDashboard(days), refetchInterval: 60_000 });

  const first = (admin?.full_name ?? '').trim().split(/\s+/)[0] || '';
  const s = data?.series ?? [];
  const c = data?.counts;
  const m = data?.money;
  const v = (x: number | undefined, f: (n: number) => string = (n) => nf.format(n)): ReactNode => (isLoading ? <SkText w={72} /> : x == null ? '—' : f(x));
  const period = days === 7 ? '7 أيام' : '30 يوم';

  // الطلب بيتجاب لوحده لما تدوس عليه
  const one = useQuery({ queryKey: ['bookings', 'one', openId], queryFn: () => fetchBooking(openId as string), enabled: Boolean(openId) });
  const open = one.data ?? null;
  const canBookings = can('bookings');
  const openBooking = (id: string) => setOpenId(id);

  const needOpen = (n: Need): (() => void) | undefined => {
    if (n.kind === 'debt') return showMoney ? () => nav('/commission') : undefined;
    if (n.kind === 'no_location') return can('providers') ? () => nav(`/providers?open=${n.id}`) : undefined;
    return canBookings ? () => openBooking(n.id) : undefined;
  };

  const waiting = (data?.quotes_late ?? 0) + (data?.needs_total ?? 0);

  return (
    <>
      <header className="dash-head">
        <div>
          <h1 className="hello">
            {greeting()}{first ? ` يا ${first}` : ''}
          </h1>
          <p className="muted">
            {fullDate.format(new Date())}
            {data ? (waiting ? ` · عندك ${waiting} حاجة مستنياك` : ' · مفيش حاجة مستنياك') : ''}
          </p>
        </div>
        <div className="seg" role="tablist" aria-label="الفترة">
          <button className={days === 7 ? 'on' : ''} onClick={() => setDays(7)}>7 أيام</button>
          <button className={days === 30 ? 'on' : ''} onClick={() => setDays(30)}>30 يوم</button>
        </div>
      </header>

      {error ? <div className="alert">تعذّر تحميل الأرقام: {(error as Error).message}</div> : null}

      <div className="kpis">
        <Kpi
          icon="⏳"
          label="بانتظار عرض السعر"
          value={v(c?.awaiting_quote)}
          hot={!!c?.awaiting_quote}
          sub={data?.quotes_late ? <span className="late-txt">{data.quotes_late} متأخر</span> : undefined}
          to="/bookings?tab=pending"
        />
        <Kpi icon="💬" label="العرض عند العميل" value={v(c?.quote_sent)} to="/bookings?tab=awaiting_customer_approval" />
        <Kpi icon="🧺" label="عند المغاسل" value={v(c?.at_laundry)} to="/bookings?tab=all" />
        <Kpi icon="🚚" label="في الطريق للعميل" value={v(c?.on_way)} to="/bookings?tab=out_for_delivery" />
        <Kpi
          icon="✅"
          label={`اتسلّمت (${period})`}
          value={v(c?.completed)}
          change={c ? pct(c.completed, c.completed_prev) : null}
          spark={s.map((d) => d.completed)}
          to="/bookings?tab=completed"
        />
        {showMoney ? (
          <>
            <Kpi
              icon="💰"
              label="عمولتك"
              value={v(m?.commission, (n) => money(n))}
              change={m ? pct(m.commission, m.commission_prev) : null}
              sub={m ? `النهارده ${money(m.today_commission)}` : undefined}
              spark={s.map((d) => d.revenue)}
              hot
            />
            <Kpi
              icon="💵"
              label="مديونية المغاسل"
              value={v(m?.debt, (n) => money(n))}
              sub={m ? `الإيرادات ${money(m.revenue)}` : undefined}
              section="money"
              to="/commission"
            />
          </>
        ) : null}
      </div>

      <div className="dash-grid">
        <section className="panel">
          <div className="panel-head">
            <h3>
              <Ico e="⏳" /> مستنية عرض سعر {data?.quotes_total ? <span className="count-pill">{data.quotes_total}</span> : null}
            </h3>
            {data?.quotes_late ? <span className="badge t-red">{data.quotes_late} عدّى عليها أكتر من {LATE_QUOTE_HOURS} ساعات</span> : null}
          </div>
          {isLoading ? (
            <MiniRowsSkeleton rows={3} />
          ) : data && !data.quotes.length ? (
            <div className="all-good">
              <span><Ico e="🎉" /></span>
              <b>كل الطلبات اتبعتلها عرض سعر</b>
              <span className="muted small">مفيش طلب مستني</span>
            </div>
          ) : (
            <div className="mini-list">
              {(data?.quotes ?? []).map((q) => (
                <QuoteRow key={q.id} q={q} onOpen={() => (canBookings ? openBooking(q.id) : undefined)} />
              ))}
              {data && data.quotes_total > data.quotes.length && canBookings ? (
                <button className="add-btn" onClick={() => nav('/bookings?tab=pending')}>عرض الكل ({data.quotes_total})</button>
              ) : null}
            </div>
          )}
        </section>

        <section className="panel needs">
          <div className="panel-head">
            <h3><Ico e="⚡" /> محتاج تحرّك {data?.needs_total ? <span className="count-pill">{data.needs_total}</span> : null}</h3>
          </div>
          <PaymentsNudge />
          <ServiceRequestsNudge />
          {isLoading ? (
            <MiniRowsSkeleton rows={3} />
          ) : data && !data.needs.length ? (
            <div className="all-good">
              <span><Ico e="🎉" /></span>
              <b>كله تمام</b>
              <span className="muted small">مفيش حاجة واقفة</span>
            </div>
          ) : (
            <div className="mini-list">
              {(data?.needs ?? []).map((n) => (
                <NeedRow key={`${n.kind}-${n.id}`} n={n} onOpen={needOpen(n)} />
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="dash-grid dash-grid-b">
        <section className="panel">
          <div className="panel-head">
            <h3><Ico e="🏆" /> أحسن المغاسل <span className="muted small">({period})</span></h3>
            {can('providers') ? <button className="mini" onClick={() => nav('/providers')}>كل المغاسل</button> : null}
          </div>
          {isLoading ? (
            <MiniRowsSkeleton rows={5} logo />
          ) : data && !data.top_laundries.length ? (
            <p className="muted small">مفيش مغاسل معتمدة لسه</p>
          ) : (
            <div className="mini-list">
              {(data?.top_laundries ?? []).map((l, i) => (
                <TopRow key={l.id} l={l} i={i} onOpen={can('providers') ? () => nav(`/providers?open=${l.id}`) : undefined} />
              ))}
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <h3><Ico e="📈" /> الطلبات</h3>
            <div className="legend">
              <span><i className="lg a" /> جديدة {c ? `(${nf.format(c.created)})` : ''}</span>
              <span><i className="lg b" /> اتسلّمت</span>
              {c && pct(c.created, c.created_prev) != null ? (
                <span className={`delta ${(pct(c.created, c.created_prev) ?? 0) >= 0 ? 'up' : 'down'}`}>
                  {(pct(c.created, c.created_prev) ?? 0) >= 0 ? '▲' : '▼'} {Math.abs(pct(c.created, c.created_prev) ?? 0)}%
                </span>
              ) : null}
            </div>
          </div>
          {s.length ? <BarChart data={s} /> : isLoading ? <ChartSkeleton n={days} /> : <div className="chart-empty muted">مفيش بيانات</div>}
        </section>
      </div>

      {open ? <BookingDrawer key={open.id} b={open} onClose={() => setOpenId(null)} /> : null}
    </>
  );
}
