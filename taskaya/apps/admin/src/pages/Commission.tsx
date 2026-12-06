import { Skeleton, SkRows, SkText } from '../components/Skeleton';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { Ico } from '../components/Ico';
import PaymentsTab, { PayCount } from '../components/PaymentsTab';
import { useAuth } from '../lib/auth';
import { money } from '../lib/bookings';
import {
  addDays, addEntry, deleteRule, fetchOverview, fetchRules, fetchStatement, fetchWeek, LEDGER_LABEL, previewRate, rpcError,
  saveRule, toNum, weekLabel, weekShort, weekStartOf, type BalanceRow, type EntryKind, type Rule, type WeekRow,
} from '../lib/commission';

const DAYS = [7, 30, 90];
const dtf = new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium', timeStyle: 'short', numberingSystem: 'latn' });
const fmtDate = (s: string | null) => (s ? dtf.format(new Date(s)) : '—');

function BalanceTag({ v }: { v: number }) {
  if (Math.abs(v) < 0.005) return <span className="badge t-gray">مفيش رصيد</span>;
  return v > 0
    ? <span className="badge t-red">عليه {money(v)}</span>
    : <span className="badge t-green">ليه {money(-v)}</span>;
}

function Kpi({ icon, label, value, sub, tone }: { icon: string; label: string; value: ReactNode; sub?: string; tone?: 'red' | 'green' }) {
  return (
    <div className={`card cm-kpi${tone ? ` ${tone}` : ''}`}>
      <div className="cm-kpi-top"><Ico e={icon} /> {label}</div>
      <div className="cm-kpi-val">{value}</div>
      {sub ? <div className="muted small">{sub}</div> : null}
    </div>
  );
}

export default function Commission() {
  const [tab, setTab] = useState<'week' | 'balances' | 'rules' | 'payments'>('week');
  const [days, setDays] = useState(30);
  const [q, setQ] = useState('');
  const [openP, setOpenP] = useState<BalanceRow | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ['commission', days],
    queryFn: () => fetchOverview(days),
    enabled: tab !== 'week',
  });

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.providers ?? []).filter((p) => !s || p.name.toLowerCase().includes(s));
  }, [data, q]);

  if (openP) return <Statement p={openP} onBack={() => setOpenP(null)} />;

  const tabs = (
    <div className="tabs">
      <button className={`tab${tab === 'week' ? ' on' : ''}`} onClick={() => setTab('week')}>التسوية الأسبوعية</button>
      <button className={`tab${tab === 'balances' ? ' on' : ''}`} onClick={() => setTab('balances')}>أرصدة المغاسل</button>
      <button className={`tab${tab === 'rules' ? ' on' : ''}`} onClick={() => setTab('rules')}>شرائح العمولة</button>
      <button className={`tab${tab === 'payments' ? ' on' : ''}`} onClick={() => setTab('payments')}>طلبات السداد <PayCount /></button>
    </div>
  );

  if (tab === 'week') {
    return (
      <>
        <h1 className="page-title">التسوية</h1>
        {tabs}
        <WeekTab onStatement={setOpenP} />
      </>
    );
  }

  return (
    <>
      <div className="sub-head">
        <h1 className="page-title" style={{ margin: 0 }}>التسوية</h1>
        <div className="tabs cm-days">
          {DAYS.map((d) => (
            <button key={d} className={`tab${days === d ? ' on' : ''}`} onClick={() => setDays(d)}>{d} يوم</button>
          ))}
        </div>
      </div>

      {error ? <div className="alert">تعذّر التحميل: {rpcError(error)}</div> : null}

      <div className="cm-kpis">
        <Kpi icon="💰" label={`العمولة في آخر ${days} يوم`} value={isLoading ? <SkText w={110} /> : money(data?.commission)}
          sub={data ? `${data.bookings} طلب · إجمالي ${money(data.volume)}` : undefined} />
        <Kpi icon="⏳" label="مديونيات لسه متدفعتش" value={isLoading ? <SkText w={110} /> : money(data?.debt_total)} tone="red" />
        <Kpi icon="💵" label="مستحقات لازم تتحوّل" value={isLoading ? <SkText w={110} /> : money(data?.owed_total)} tone="green" />
        <Kpi icon="✅" label={`اتسدد في آخر ${days} يوم`} value={isLoading ? <SkText w={110} /> : money(data?.settled)} />
      </div>

      {tabs}

      {tab === 'payments' ? <PaymentsTab /> : tab === 'rules' ? <Rules /> : (
        <>
          <div className="toolbar">
            <input className="inp search" placeholder="ابحث باسم المغسلة" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {!isLoading && shown.length === 0 ? <div className="card muted">مفيش مغاسل هنا</div> : null}
          {shown.length || isLoading ? (
            <div className="card cm-scroll">
              <table className="cm-table">
                <thead><tr><th>المغسلة</th><th>الرصيد</th><th>آخر حركة</th></tr></thead>
                <tbody>
                  {isLoading ? <SkRows cols={3} rows={8} /> : null}
                  {shown.map((p) => (
                    <tr key={p.id} className="cm-row" onClick={() => setOpenP(p)}>
                      <td><b>{p.name}</b></td>
                      <td><BalanceTag v={p.balance} /></td>
                      <td className="muted small">{fmtDate(p.last_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      )}
    </>
  );
}

// ---------- التسوية الأسبوعية ----------
const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (n: number) => r2(n).toLocaleString('en-US');

function Closing({ v }: { v: number }) {
  if (Math.abs(v) < 0.005) return <span className="badge t-gray">مسوّاة</span>;
  return v > 0
    ? <span className="badge t-red">عليها {money(v)}</span>
    : <span className="badge t-green">ليها {money(-v)}</span>;
}

function weekMessage(r: WeekRow, start: string) {
  const due = r.closing > 0 ? `المطلوب ${num(r.closing)} ج` : r.closing < 0 ? `ليكي ${num(-r.closing)} ج` : 'الحساب متسوّي';
  return `حساب ${r.name} عن أسبوع ${weekShort(start)}: عمولة ${num(r.commission)}، كوبونات −${num(-r.coupon_credit)}${r.settled ? `، سدّدتي ${num(r.settled)}` : ''}${r.paid_out ? `، حوّلنالك ${num(r.paid_out)}` : ''}${r.adjustments ? `، تسويات ${num(r.adjustments)}` : ''}، ${due}`;
}

function downloadCsv(rows: WeekRow[], start: string) {
  const head = ['المغسلة', 'الموبايل', 'طلبات اتسلّمت', 'المبيعات', 'العمولة', 'كوبونات', 'سدّدت', 'حوّلنالها', 'تسويات', 'رصيد قبل', 'صافي الأسبوع', 'الرصيد'];
  const cell = (v: string | number | null) => {
    const t = String(v ?? '');
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const lines = [head, ...rows.map((r) => [
    r.name, r.phone, r.orders_done, r2(r.sales), r2(r.commission), r2(r.coupon_credit), r2(r.settled), r2(r.paid_out), r2(r.adjustments),
    r2(r.opening), r2(r.week_net), r2(r.closing),
  ])].map((l) => l.map(cell).join(','));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `taskaya-settlement-${start}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function WeekTab({ onStatement }: { onStatement: (p: BalanceRow) => void }) {
  const [thisWeek] = useState(() => weekStartOf());
  const [start, setStart] = useState(thisWeek);
  const [payId, setPayId] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const canMoney = useAuth().can('money', true);
  const { data, isLoading, error } = useQuery({ queryKey: ['week', start], queryFn: () => fetchWeek(start) });
  const rows = data ?? [];

  const sum = (f: (r: WeekRow) => number) => rows.reduce((a, r) => a + f(r), 0);
  const copy = async (r: WeekRow) => {
    try {
      await navigator.clipboard.writeText(weekMessage(r, start));
      setCopied(r.provider_id);
      setTimeout(() => setCopied((c) => (c === r.provider_id ? null : c)), 1800);
    } catch {
      window.prompt('انسخ الرسالة', weekMessage(r, start));
    }
  };

  return (
    <>
      <div className="wk-bar">
        <button className="icon-btn wk-arrow" title="الأسبوع اللي فات" onClick={() => setStart(addDays(start, -7))}>›</button>
        <b className="wk-label">{weekLabel(start)}</b>
        <button className="icon-btn wk-arrow" title="الأسبوع اللي بعده" disabled={start >= thisWeek}
          onClick={() => setStart(addDays(start, 7))}>‹</button>
        {start !== thisWeek ? <button className="chip" onClick={() => setStart(thisWeek)}>الأسبوع ده</button> : null}
        <span className="wk-grow" />
        <button className="btn btn-neutral cm-mini" disabled={!rows.length} onClick={() => downloadCsv(rows, start)}>
          <Ico e="⬇️" /> تصدير CSV
        </button>
      </div>

      {error ? <div className="alert">تعذّر التحميل: {rpcError(error)}</div> : null}

      <div className="cm-kpis">
        <Kpi icon="💰" label="عمولة الأسبوع" value={isLoading ? <SkText w={110} /> : money(sum((r) => r.commission))}
          sub={data ? `${sum((r) => r.orders_done)} طلب اتسلّم · مبيعات ${money(sum((r) => r.sales))}` : undefined} />
        <Kpi icon="🎟️" label="كوبونات على تاسكاية" value={isLoading ? <SkText w={110} /> : money(-sum((r) => r.coupon_credit))} tone="green" />
        <Kpi icon="✅" label="سدّدت المغاسل" value={isLoading ? <SkText w={110} /> : money(sum((r) => r.settled))}
          sub={data && sum((r) => r.paid_out) ? `حوّلنا للمغاسل ${money(sum((r) => r.paid_out))}` : undefined} />
        <Kpi icon="⏳" label="الباقي على المغاسل" value={isLoading ? <SkText w={110} /> : money(sum((r) => Math.max(r.closing, 0)))} tone="red" />
      </div>

      {data && rows.length === 0 ? <div className="card muted">مفيش حركات في الأسبوع ده</div> : null}
      {rows.length || isLoading ? (
        <div className="card cm-scroll">
          <table className="cm-table">
            <thead>
              <tr>
                <th>المغسلة</th><th>طلبات اتسلّمت</th><th>المبيعات</th><th>العمولة</th><th>كوبونات</th>
                <th>سدّدت</th><th>حوّلنالها</th><th>تسويات</th><th>رصيد قبل</th><th>صافي الأسبوع</th>
                <th>{start === thisWeek ? 'الرصيد دلوقتي' : 'الرصيد آخر الأسبوع'}</th><th />
              </tr>
            </thead>
            <tbody>
              {isLoading ? <SkRows cols={12} rows={6} /> : null}
              {rows.map((r) => (
                <Fragment key={r.provider_id}>
                  <tr>
                    <td>
                      <b>{r.name}</b>
                      {r.phone ? <div className="muted small" dir="ltr">{r.phone}</div> : null}
                    </td>
                    <td className="num">{r.orders_done}</td>
                    <td className="num">{money(r.sales)}</td>
                    <td className="num">{money(r.commission)}</td>
                    <td className="num">{r.coupon_credit ? `−${money(-r.coupon_credit)}` : '—'}</td>
                    <td className="num">{r.settled ? money(r.settled) : '—'}</td>
                    <td className="num">{r.paid_out ? money(r.paid_out) : '—'}</td>
                    <td className="num">{r.adjustments ? money(r.adjustments) : '—'}</td>
                    <td className="num">{money(r.opening)}</td>
                    <td className="num">{money(r.week_net)}</td>
                    <td><Closing v={r.closing} /></td>
                    <td>
                      <div className="wk-acts">
                        {canMoney && start === thisWeek && Math.abs(r.closing) >= 0.005 ? (
                          <button className="btn btn-primary cm-mini" onClick={() => setPayId(payId === r.provider_id ? null : r.provider_id)}>
                            تسجيل دفعة
                          </button>
                        ) : null}
                        <button className="btn btn-neutral cm-mini" onClick={() => onStatement({
                          id: r.provider_id, name: r.name, kind: 'individual', logo_url: r.logo_url, balance: r.closing, last_at: null,
                        })}>كشف الحساب</button>
                        <button className="btn btn-neutral cm-mini" onClick={() => void copy(r)}>
                          {copied === r.provider_id ? 'اتنسخت ✓' : 'نسخ رسالة'}
                        </button>
                      </div>
                    </td>
                  </tr>
                  {payId === r.provider_id ? (
                    <tr><td colSpan={12}><PayRow r={r} start={start} onDone={() => setPayId(null)} /></td></tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}

// دفعة من المغسلة (عليها) = settlement ، تحويل للمغسلة (ليها) = payout
function PayRow({ r, start, onDone }: { r: WeekRow; start: string; onDone: () => void }) {
  const qc = useQueryClient();
  const kind: EntryKind = r.closing > 0 ? 'settlement' : 'payout';
  const [amount, setAmount] = useState(String(r2(Math.abs(r.closing))));
  const [note, setNote] = useState(`تسوية أسبوع ${weekShort(start)}`);
  const [err, setErr] = useState('');
  const save = useMutation({
    mutationFn: () => {
      const n = toNum(amount);
      if (!(n > 0)) throw new Error('BAD_AMOUNT');
      return addEntry(r.provider_id, kind, n, note);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['week'] });
      void qc.invalidateQueries({ queryKey: ['commission'] });
      void qc.invalidateQueries({ queryKey: ['statement', r.provider_id] });
      onDone();
    },
    onError: (e) => setErr(rpcError(e)),
  });
  return (
    <div className="cm-form-row">
      <span className="muted small">{kind === 'settlement' ? 'المغسلة دفعت' : 'حوّلنا للمغسلة'}</span>
      <input className="inp" inputMode="decimal" placeholder="المبلغ" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <input className="inp" placeholder="ملاحظة" value={note} onChange={(e) => setNote(e.target.value)} />
      <button className="btn btn-primary cm-mini" disabled={save.isPending || !amount.trim()} onClick={() => save.mutate()}>
        {save.isPending ? '…' : 'تسجيل'}
      </button>
      <button className="btn btn-neutral cm-mini" onClick={onDone}>إلغاء</button>
      {err ? <div className="cm-err">{err}</div> : null}
    </div>
  );
}

const MODES: { k: EntryKind; label: string; hint: string }[] = [
  { k: 'settlement', label: 'تسجيل سداد', hint: 'المغسلة دفعتلك من المديونية اللي عليها' },
  { k: 'payout', label: 'تسجيل تحويل', hint: 'إنت حوّلت للمغسلة من مستحقاتها' },
  { k: 'adjustment', label: 'تسوية يدوية', hint: 'تصحيح الرصيد بالزيادة أو النقص' },
];

function Statement({ p, onBack }: { p: BalanceRow; onBack: () => void }) {
  const qc = useQueryClient();
  const { can } = useAuth();
  const canMoney = can('money', true);
  const { data, isLoading, error } = useQuery({ queryKey: ['statement', p.id], queryFn: () => fetchStatement(p.id) });
  const balance = data ? (data[0]?.balance ?? 0) : p.balance;
  const [mode, setMode] = useState<EntryKind>('settlement');
  const [amount, setAmount] = useState('');
  const [sign, setSign] = useState<1 | -1>(1);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['statement', p.id] });
    void qc.invalidateQueries({ queryKey: ['commission'] });
    void qc.invalidateQueries({ queryKey: ['week'] });
  };
  const add = useMutation({
    mutationFn: () => {
      const n = toNum(amount);
      if (!(n > 0)) throw new Error('BAD_AMOUNT');
      return addEntry(p.id, mode, mode === 'adjustment' ? n * sign : n, note);
    },
    onSuccess: () => { setAmount(''); setNote(''); setErr(''); setMsg('اتسجلت الحركة'); refresh(); },
    onError: (e) => { setMsg(''); setErr(rpcError(e)); },
  });

  const quick = mode === 'settlement' && balance > 0 ? balance : mode === 'payout' && balance < 0 ? -balance : null;
  const cur = MODES.find((m) => m.k === mode) ?? MODES[0];

  return (
    <>
      <div className="cm-head">
        <button className="btn btn-neutral" onClick={onBack}>→ رجوع</button>
        <h1 className="page-title">{p.name}</h1>
        <BalanceTag v={balance} />
      </div>

      {canMoney ? (
        <div className="card cm-form">
          <div className="tabs cm-days">
            {MODES.map((m) => (
              <button key={m.k} className={`tab${mode === m.k ? ' on' : ''}`}
                onClick={() => { setMode(m.k); setErr(''); setMsg(''); }}>
                {m.label}
              </button>
            ))}
          </div>
          <div className="muted small">{cur.hint}</div>
          <div className="cm-form-row">
            {mode === 'adjustment' ? (
              <div className="tabs cm-days">
                <button className={`tab${sign === 1 ? ' on' : ''}`} onClick={() => setSign(1)}>يزوّد اللي عليه</button>
                <button className={`tab${sign === -1 ? ' on' : ''}`} onClick={() => setSign(-1)}>يقلّل اللي عليه</button>
              </div>
            ) : null}
            <input className="inp" inputMode="decimal" placeholder="المبلغ بالجنيه" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <input className="inp" placeholder="ملاحظة (اختياري) — مثلاً: فودافون كاش" value={note} onChange={(e) => setNote(e.target.value)} />
            {quick ? <button className="btn btn-neutral" onClick={() => setAmount(String(quick))}>المبلغ كله ({money(quick)})</button> : null}
            <button className="btn btn-primary" disabled={add.isPending || !amount.trim()} onClick={() => add.mutate()}>
              {add.isPending ? '…' : 'تسجيل'}
            </button>
          </div>
          {err ? <div className="cm-err">{err}</div> : null}
          {msg ? <div className="note">{msg}</div> : null}
        </div>
      ) : null}

      <h3 className="cm-title"><Ico e="📋" /> كشف الحساب</h3>
      {error ? <div className="alert">تعذّر التحميل: {rpcError(error)}</div> : null}
      {data && data.length === 0 ? <div className="card muted">مفيش حركات لسه</div> : null}
      {data?.length || isLoading ? (
        <div className="card cm-scroll">
          <table className="cm-table">
            <thead><tr><th>التاريخ</th><th>الحركة</th><th>المبلغ</th><th>الرصيد بعدها</th></tr></thead>
            <tbody>
              {isLoading ? <SkRows cols={4} rows={6} /> : null}
              {(data ?? []).map((r) => (
                <tr key={r.id}>
                  <td className="muted small">{fmtDate(r.created_at)}</td>
                  <td>
                    <div>{LEDGER_LABEL[r.kind]}</div>
                    <div className="muted small">
                      {r.booking_number ? `طلب #${r.booking_number}` : ''}
                      {r.price != null ? ` · ${money(r.price)}` : ''}
                      {r.rate != null && r.kind === 'commission' ? ` · ${r.rate}%` : ''}
                      {r.note ? ` · ${r.note}` : ''}
                    </div>
                  </td>
                  <td className={r.amount > 0 ? 'cm-plus' : 'cm-minus'}>{r.amount > 0 ? '+' : '−'} {money(Math.abs(r.amount))}</td>
                  <td><BalanceTag v={r.balance} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="muted small cm-legend">+ بالأحمر = بيزوّد اللي على المغسلة · − بالأخضر = بيقلّله</div>
        </div>
      ) : null}
    </>
  );
}

// عمولة المغاسل: قايمة واحدة بس — كل سطر = "الطلبات اللي سعرها من X ج فأكتر ← نسبة Y%"
function Rules() {
  const qc = useQueryClient();
  const canEdit = useAuth().can('money', true);
  const { data, isLoading, error } = useQuery({ queryKey: ['commission-rules'], queryFn: fetchRules });
  const [tryPrice, setTryPrice] = useState('500');
  const rows = (data ?? []).filter((r) => r.is_active && !r.provider_id && !r.category_id && r.provider_kind === null);
  const reload = () => void qc.invalidateQueries({ queryKey: ['commission-rules'] });
  const price = toNum(tryPrice) || 0;
  const hit = previewRate(rows, price);
  const rate = hit?.rate_percent ?? 0;

  return (
    <>
      <p className="note">
        العمولة بتتحسب مرة واحدة لما العميل يوافق على السعر، وبتتثبت على الطلب. الطلب بياخد نسبة آخر سطر سعره وصله.
        أي تعديل هنا بيأثر على الطلبات الجاية بس.
      </p>
      {error ? <div className="alert">تعذّر التحميل: {rpcError(error)}</div> : null}
      {isLoading ? <Skeleton kind="table" /> : null}
      {data ? (
        <div className="card cm-one">
          <h3 className="cm-title"><Ico e="🧺" /> عمولة المغاسل</h3>
          {rows.length === 0 ? <div className="muted small cm-empty">مفيش نسبة — العمولة هتبقى 0%</div> : null}
          {rows.map((r, i) => (
            <RuleRow key={r.id} r={r} canEdit={canEdit} onDone={reload} first={i === 0} />
          ))}
          {canEdit ? <RuleRow canEdit onDone={reload} /> : null}
        </div>
      ) : null}
      {data ? (
        <div className="card cm-try">
          <b><Ico e="🔍" /> جرّب سعر طلب:</b>
          <input className="inp cm-num" inputMode="decimal" value={tryPrice} onChange={(e) => setTryPrice(e.target.value)} />
          <span className="muted small">ج</span>
          <span className="badge t-blue">العمولة: {rate}% = {money(Math.round(price * rate) / 100)}</span>
        </div>
      ) : null}
    </>
  );
}

function RuleRow({ r, canEdit, onDone, first }: { r?: Rule; canEdit: boolean; onDone: () => void; first?: boolean }) {
  const [min, setMin] = useState(r ? String(r.min_price) : '');
  const [rate, setRate] = useState(r ? String(r.rate_percent) : '');
  const [err, setErr] = useState('');
  const dirty = !r || String(r.min_price) !== min || String(r.rate_percent) !== rate;

  const save = useMutation({
    mutationFn: () => {
      const m = toNum(min || '0');
      const t = toNum(rate);
      if (!(m >= 0) || !rate.trim() || !(t >= 0 && t <= 100)) throw new Error('BAD_RULE');
      return saveRule({ id: r?.id, provider_kind: null, min_price: m, rate_percent: t });
    },
    onSuccess: () => { if (!r) { setMin(''); setRate(''); } setErr(''); onDone(); },
    onError: (e) => setErr(rpcError(e)),
  });
  const del = useMutation({
    mutationFn: () => deleteRule(r!.id),
    onSuccess: onDone,
    onError: (e) => setErr(rpcError(e)),
  });

  return (
    <div className={`cm-rule${r ? '' : ' cm-new'}`}>
      <span className="muted small">{r ? 'الطلبات اللي سعرها من' : 'نسبة جديدة: من'}</span>
      <input className="inp cm-num" inputMode="decimal" placeholder="1000" value={min} disabled={!canEdit} onChange={(e) => setMin(e.target.value)} />
      <span className="muted small">ج فأكتر ←</span>
      <input className="inp cm-num" inputMode="decimal" placeholder="10" value={rate} disabled={!canEdit} onChange={(e) => setRate(e.target.value)} />
      <span className="muted small">%</span>
      {canEdit && dirty ? (
        <button className="btn btn-primary cm-mini" disabled={save.isPending} onClick={() => save.mutate()}>
          {r ? 'حفظ' : 'إضافة'}
        </button>
      ) : null}
      {canEdit && r && !first ? (
        <button className="icon-btn cm-del" title="حذف" disabled={del.isPending}
          onClick={() => { if (window.confirm('تمسح النسبة دي؟')) del.mutate(); }}>
          <Ico e="🗑" />
        </button>
      ) : null}
      {err ? <div className="cm-err">{err}</div> : null}
    </div>
  );
}
