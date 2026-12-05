import { Link, useNavigate } from 'react-router-dom';
import { Ico } from '../components/Ico';
import { SkText } from '../components/Skeleton';
import type { Order } from '../lib/data';
import { ago, money } from '../lib/format';
import { useLaundry, useLedger, useOrders } from '../lib/queries';
import { BOARD, statusOf } from '../lib/status';

const greeting = () => {
  const h = new Date().getHours();
  return h >= 5 && h < 16 ? 'صباح الخير' : 'مساء الخير';
};

const sameMonth = (iso: string) => {
  const d = new Date(iso);
  const n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth();
};

// عدد الطلبات اللي وصلت كل يوم في آخر ٧ أيام (النهارده آخر عمود)
function lastWeek(list: Order[], counts?: number[]) {
  const days: { label: string; full: string; n: number }[] = [];
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  for (let i = 6; i >= 0; i--) {
    const d = new Date(start);
    d.setDate(d.getDate() - i);
    const next = new Date(d);
    next.setDate(d.getDate() + 1);
    const n = counts && counts.length === 7 ? counts[6 - i] : list.filter((o) => {
      const t = new Date(o.createdAt).getTime();
      return t >= d.getTime() && t < next.getTime();
    }).length;
    days.push({
      label: i === 0 ? 'النهارده' : d.toLocaleDateString('ar-EG', { weekday: 'short' }),
      full: d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'short' }),
      n,
    });
  }
  return days;
}

// ارتفاعات أعمدة الهيكل لحد ما الأرقام توصل
const SK_H = [40, 65, 30, 80, 55, 70, 45];

export default function Dashboard() {
  const nav = useNavigate();
  const { data: me } = useLaundry();
  const q = useOrders();
  const ledger = useLedger();
  const list = q.data?.list ?? [];
  const stats = q.data?.stats ?? null; // من السيرفر (046) — من غير ما نحمّل كل التاريخ

  const by = (tab: string) => list.filter((o) => statusOf(o.status).tab === tab);
  const fresh = by('new').sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
  const waiting = by('waiting');
  const active = by('active');
  const doneMonth = list.filter((o) => o.status === 'completed' && sameMonth(o.updatedAt));
  const revenue = stats ? stats.monthRevenue : doneMonth.reduce((a, o) => a + (o.price ?? 0), 0);
  const balance = (ledger.data ?? []).reduce((a, r) => a + r.amount, 0);
  const week = lastWeek(list, stats?.week);
  const weekMax = Math.max(1, ...week.map((d) => d.n));
  const weekTotal = week.reduce((a, d) => a + d.n, 0);
  const stages = BOARD.slice(2).filter((s) => s.key !== 'done').map((s) => ({ ...s, n: list.filter((o) => s.statuses.includes(o.status)).length }));
  const stageMax = Math.max(1, ...stages.map((s) => s.n));
  const loading = q.isPending;

  const kpis = [
    { e: '📥', label: 'طلبات جديدة', hint: 'مستنية عرض سعر منك', n: fresh.length, to: '/orders?tab=new', hot: fresh.length > 0 },
    { e: '⏳', label: 'مستنية العميل', hint: 'عروض أسعار اتبعتت', n: waiting.length, to: '/orders?tab=waiting' },
    { e: '🧺', label: 'شغالة دلوقتي', hint: 'من التأكيد لحد التوصيل', n: active.length, to: '/orders?view=board' },
  ];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow">{new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1>{greeting()}{me ? `، ${me.name}` : ''}</h1>
        </div>
        <div className="head-actions">
          <button className="btn ghost" onClick={() => void q.refetch()} disabled={q.isFetching}>
            <Ico e="🔄" className={q.isFetching ? 'spin' : ''} /> تحديث
          </button>
          <Link className="btn primary" to="/orders">
            <Ico e="📋" /> كل الطلبات
          </Link>
        </div>
      </div>

      {me && !me.isAvailable ? (
        <div className="banner warn">
          <Ico e="⏻" size={20} />
          <div>
            <b>المغسلة مقفولة دلوقتي</b>
            <span>العملاء مش شايفينك في التطبيق ومش هيجيلك طلبات جديدة. افتحها من الزرار اللي في القايمة.</span>
          </div>
        </div>
      ) : null}

      {q.isError ? (
        <div className="card empty">
          <Ico e="⚠" size={28} />
          <b>معرفناش نجيب الطلبات</b>
          <button className="btn ghost" onClick={() => void q.refetch()}>حاول تاني</button>
        </div>
      ) : null}

      {/* ===== الأرقام المهمة ===== */}
      <div className="kpis">
        {kpis.map((k) => (
          <Link key={k.label} to={k.to} className={`card kpi${k.hot ? ' hot' : ''}`}>
            <div className="kpi-top">
              <span className="kpi-ic"><Ico e={k.e} /></span>
              <Ico e="←" className="kpi-go" />
            </div>
            <div className="kpi-n">{loading ? <span className="skel-line" /> : k.n.toLocaleString('ar-EG')}</div>
            <div className="kpi-label">{k.label}</div>
            <div className="kpi-hint">{k.hint}</div>
          </Link>
        ))}
        <Link to="/wallet" className="card kpi dark">
          <div className="kpi-top">
            <span className="kpi-ic"><Ico e="📈" /></span>
            <Ico e="←" className="kpi-go" />
          </div>
          <div className="kpi-n">{loading ? <span className="skel-line" /> : money(revenue)}</div>
          <div className="kpi-label">إيراد الشهر ده</div>
          <div className="kpi-hint">
            {loading ? <SkText w={110} /> : (
              <>
                {doneMonth.length.toLocaleString('ar-EG')} طلب اتسلّم
                {ledger.data && balance > 0.004 ? ` · عليك ${money(balance)} عمولة` : ''}
              </>
            )}
          </div>
        </Link>
      </div>

      <div className="dash-grid">
        {/* ===== محتاج إجراء ===== */}
        <section className="card block">
          <div className="block-head">
            <div>
              <h2>محتاج إجراء منك</h2>
              <p>الطلبات الجديدة — الأقدم فوق عشان ماحدش يستنى</p>
            </div>
            {fresh.length ? <span className="count hot">{fresh.length.toLocaleString('ar-EG')}</span> : null}
          </div>
          {loading ? (
            <div className="action-list" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="action-row sk-static">
                  <span className="ar-num"><SkText w={34} /></span>
                  <span className="ar-main">
                    <b><SkText w={`${45 - i * 8}%`} /></b>
                    <span className="ar-text"><SkText w={`${75 - i * 10}%`} /></span>
                  </span>
                  <span className="ar-cta"><SkText w={70} /></span>
                </div>
              ))}
            </div>
          ) : null}
          {!loading && !fresh.length ? (
            <div className="all-clear">
              <span className="ac-ic"><Ico e="✓" size={22} /></span>
              <b>مفيش حاجة مستنياك</b>
              <span>كل الطلبات الجديدة اتبعتلها عروض أسعار.</span>
            </div>
          ) : null}
          <div className="action-list">
            {fresh.slice(0, 6).map((o) => (
              <button key={o.id} className="action-row" onClick={() => nav(`/orders?tab=new&open=${o.id}&quote=1`)}>
                <span className="ar-num">#{o.number}</span>
                <span className="ar-main">
                  <b>{o.customerName?.trim().split(/\s+/)[0] ?? 'عميل'} · <span className="muted">{ago(o.createdAt)}</span></b>
                  <span className="ar-text">{o.quoteRejectReason ? `رفض العرض: ${o.quoteRejectReason}` : o.requestText?.trim() || 'العميل ماكتبش تفاصيل'}</span>
                </span>
                <span className="ar-cta">
                  {o.quoteRejectReason ? 'عرض جديد' : 'ابعت عرض'} <Ico e="←" />
                </span>
              </button>
            ))}
          </div>
          {fresh.length > 6 ? (
            <Link className="more-link" to="/orders?tab=new">
              وكمان {(fresh.length - 6).toLocaleString('ar-EG')} طلب <Ico e="←" />
            </Link>
          ) : null}
        </section>

        <div className="dash-side">
          {/* ===== مراحل الشغل ===== */}
          <section className="card block">
            <div className="block-head">
              <div>
                <h2>مراحل الشغل</h2>
                <p>الطلبات المؤكدة في كل مرحلة</p>
              </div>
              <Link className="btn ghost sm" to="/orders?view=board"><Ico e="🗂" /> اللوحة</Link>
            </div>
            <div className="stages">
              {stages.map((s) => (
                <Link key={s.key} to="/orders?view=board" className="stage">
                  <span className="st-name">
                    <i style={{ background: statusOf(s.statuses[0]).color }} />
                    {s.ar}
                  </span>
                  <span className="st-bar"><span style={{ width: `${(s.n / stageMax) * 100}%`, background: statusOf(s.statuses[0]).color }} /></span>
                  <b className="st-n">{loading ? <SkText w={16} /> : s.n.toLocaleString('ar-EG')}</b>
                </Link>
              ))}
            </div>
          </section>

          {/* ===== آخر ٧ أيام ===== */}
          <section className="card block">
            <div className="block-head">
              <div>
                <h2>الطلبات في آخر ٧ أيام</h2>
                <p>{loading ? <SkText w={90} /> : `${weekTotal.toLocaleString('ar-EG')} طلب وصلك`}</p>
              </div>
            </div>
            <div className={`week${loading ? ' loading' : ''}`} role="img" aria-label={week.map((d) => `${d.full}: ${d.n}`).join('، ')}>
              {week.map((d, i) => (
                <div key={i} className={`wk${i === 6 ? ' today' : ''}`}>
                  <span className="wk-tip">{d.full}<b>{d.n.toLocaleString('ar-EG')} طلب</b></span>
                  <span className="wk-track">
                    <span className="wk-bar" style={{ height: loading ? `${SK_H[i % 7]}%` : `${Math.max(d.n ? 8 : 2, (d.n / weekMax) * 100)}%` }} />
                  </span>
                  <span className="wk-day">{d.label}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
