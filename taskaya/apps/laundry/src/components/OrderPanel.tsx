import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useUid } from '../lib/auth';
import { cancelOrder, sendQuote, setOrderStatus, type Order } from '../lib/data';
import { ago, dateTime, km, localPhone, money, toNum } from '../lib/format';
import { useLaundry } from '../lib/queries';
import { canCancel, canQuote, cancelStatusFor, isCancelled, isNew, isWaiting, NEXT, stepIndex, STEPS } from '../lib/status';
import { useToast } from '../lib/toast';
import { Ico } from './Ico';
import { StatusBadge } from './StatusBadge';

type Mode = null | 'quote' | 'cancel';

const REASONS = ['مش متاحين في الميعاد ده', 'العنوان خارج منطقة شغلنا', 'مش هنقدر ننضف النوع ده', 'العميل طلب الإلغاء'];

function Row({ e, label, children }: { e: string; label: string; children: ReactNode }) {
  return (
    <div className="d-row">
      <span className="d-ic"><Ico e={e} /></span>
      <span className="d-label">{label}</span>
      <span className="d-val">{children}</span>
    </div>
  );
}

// شريط مراحل الطلب: عرض السعر → مؤكد → الاستلام → التنظيف → جاهز → التوصيل → اتسلّم
function Stepper({ status }: { status: string }) {
  const at = stepIndex(status);
  return (
    <ol className="stepper" aria-label="مراحل الطلب">
      {STEPS.map((s, i) => (
        <li key={s.key} className={i < at || status === 'completed' ? 'done' : i === at ? 'now' : ''}>
          <span className="sp-dot">{i < at || status === 'completed' ? <Ico e="✓" size={12} /> : null}</span>
          <span className="sp-label">{s.ar}</span>
        </li>
      ))}
    </ol>
  );
}

export function OrderPanel({ o, initialMode = null, onClose, onDone }: { o: Order; initialMode?: Mode; onClose: () => void; onDone: () => Promise<void> }) {
  const uid = useUid();
  const qc = useQueryClient();
  const toast = useToast();
  const { data: me } = useLaundry();
  const unit = me?.priceUnit === 'sqm' ? 'م²' : 'قطعة';
  const canQ = canQuote(o.status);
  const [mode, setMode] = useState<Mode>(initialMode === 'quote' && canQ ? 'quote' : null);
  // حاسبة العرض: الكمية × سعر الوحدة = الإجمالي (والإجمالي ينفع يتكتب بإيده)
  const [qty, setQty] = useState('');
  const [unitPrice, setUnitPrice] = useState(me?.priceFrom != null ? String(me.priceFrom) : '');
  const [price, setPrice] = useState(o.price != null ? String(o.price) : '');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  // التليفون والعنوان بيرجعوا من السيرفر بس بعد ما الطلب يتقبل
  const contact = o.accepted || !!o.customerPhone || !!o.address;
  const next = NEXT[o.status];
  const fresh = isNew(o.status);
  const rejecting = cancelStatusFor(o.status) === 'rejected'; // رفض (pending) ولا إلغاء
  const waiting = isWaiting(o.status);
  const cancelled = isCancelled(o.status);
  const done = !next && !canQ && !canCancel(o.status);
  const name = o.customerName ? (contact ? o.customerName : o.customerName.trim().split(/\s+/)[0]) : 'عميل';
  const wa = o.customerPhone ? `https://wa.me/${o.customerPhone.replace(/\D/g, '')}` : null;

  const calc = (q: string, u: string) => {
    const a = toNum(q);
    const b = toNum(u);
    if (a > 0 && b > 0) {
      const total = Math.round(a * b * 100) / 100;
      setPrice(String(total));
      if (!note.trim() || note.startsWith('السعر لـ')) setNote(`السعر لـ ${a.toLocaleString('ar-EG')} ${unit} × ${money(b)}`);
    }
  };

  const go = (m: Mode) => {
    setErr('');
    setMode(m);
  };
  const run = async (fn: () => Promise<string | null>, success: string) => {
    setErr('');
    setBusy(true);
    const e = await fn();
    if (e) {
      setBusy(false);
      setErr(e);
      return;
    }
    void qc.invalidateQueries({ queryKey: ['ledger', uid] });
    await onDone();
    setBusy(false);
    setMode(null);
    toast(success);
  };

  const copy = (text: string) => {
    void navigator.clipboard?.writeText(text).then(() => toast('اتنسخ'));
  };

  const submitQuote = () => {
    const n = toNum(price);
    if (!(n > 0)) return setErr('اكتب سعر صحيح');
    void run(() => sendQuote(o.id, n, note), 'عرض السعر اتبعت للعميل');
  };

  return (
    <aside className="drawer" role="dialog" aria-label={`طلب رقم ${o.number}`}>
      <div className="dr-head">
        <div className="dr-title">
          <span className="eyebrow">وصل {ago(o.createdAt)}</span>
          <h2>
            طلب <span className="num">#{o.number}</span>
          </h2>
          <StatusBadge status={o.status} />
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="قفل (Esc)" title="قفل (Esc)">
          <Ico e="✕" />
        </button>
      </div>

      <div className="dr-body">
        {cancelled ? (
          <div className="hint danger">
            <Ico e="🚫" />
            <span>{o.status === 'rejected' ? 'الطلب اترفض' : 'الطلب اتلغى'}{o.cancelReason ? ` — ${o.cancelReason}` : ''}</span>
          </div>
        ) : (
          <Stepper status={o.status} />
        )}

        <div className="request-box">
          <div className="rb-label"><Ico e="📝" /> طلب العميل</div>
          <p>{o.requestText?.trim() || 'العميل ماكتبش تفاصيل'}</p>
        </div>

        {waiting ? (
          <div className="hint accent">
            <Ico e="⏳" />
            <span>عرضك ({money(o.price)}) مستني موافقة العميل. لو رفض هيرجعلك بالسبب — وتقدر تبعت عرض بديل دلوقتي.</span>
          </div>
        ) : null}
        {o.quoteRejectReason && canQ ? (
          <div className="hint danger">
            <Ico e="⚠" />
            <span>العميل رفض عرض السعر: «{o.quoteRejectReason}»</span>
          </div>
        ) : null}

        {/* ===== عرض السعر ===== */}
        {mode === 'quote' ? (
          <div className="form-box">
            <div className="rb-label"><Ico e="🧮" /> عرض سعر</div>
            <div className="calc">
              <label className="field">
                <span>الكمية ({unit})</span>
                <input inputMode="decimal" dir="ltr" value={qty} autoFocus onChange={(e) => { setQty(e.target.value); calc(e.target.value, unitPrice); }} placeholder="0" />
              </label>
              <span className="calc-x">×</span>
              <label className="field">
                <span>سعر الـ{unit}</span>
                <input inputMode="decimal" dir="ltr" value={unitPrice} onChange={(e) => { setUnitPrice(e.target.value); calc(qty, e.target.value); }} placeholder="0" />
              </label>
            </div>
            <label className="field total">
              <span>الإجمالي اللي هيوصل للعميل (جنيه)</span>
              <input
                inputMode="decimal"
                dir="ltr"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') submitQuote(); }}
                placeholder="0"
              />
            </label>
            <label className="field">
              <span>ملاحظة للعميل (اختياري)</span>
              <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلاً: شامل الاستلام والتوصيل، والسعر النهائي بعد القياس" />
            </label>
            <p className="muted small">
              {fresh ? 'العميل هيوصله العرض ويوافق أو يرفض.' : 'الطلب هيستنى موافقة العميل على السعر الجديد قبل ما تكمّل.'}
            </p>
          </div>
        ) : null}

        {/* ===== الإلغاء / الرفض ===== */}
        {mode === 'cancel' ? (
          <div className="form-box danger">
            <div className="rb-label"><Ico e="🚫" /> {rejecting ? 'سبب الرفض' : 'سبب الإلغاء'}</div>
            <div className="chips">
              {REASONS.map((r) => (
                <button key={r} className={`chip${reason === r ? ' on' : ''}`} onClick={() => setReason(r)}>{r}</button>
              ))}
            </div>
            <label className="field">
              <span>السبب</span>
              <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="اكتب السبب" />
            </label>
            <p className="muted small">العميل هيشوف السبب ده.</p>
          </div>
        ) : null}

        {/* ===== بيانات التواصل: بعد التأكيد بس ===== */}
        {contact ? (
          <div className="contact">
            <div className="rb-label"><Ico e="🛡" /> {o.customerName ?? 'العميل'}</div>
            {o.customerPhone ? (
              <div className="contact-phone">
                <bdi dir="ltr">{localPhone(o.customerPhone)}</bdi>
                <div className="contact-btns">
                  <a className="btn ghost sm" href={`tel:${o.customerPhone}`}><Ico e="📞" /> اتصال</a>
                  {wa ? <a className="btn ghost sm" href={wa} target="_blank" rel="noreferrer"><Ico e="💬" /> واتساب</a> : null}
                  <button className="btn ghost sm icon-only" onClick={() => copy(localPhone(o.customerPhone!))} title="نسخ الرقم"><Ico e="📄" /></button>
                </div>
              </div>
            ) : null}
            {o.address ? (
              <div className="contact-addr">
                <Ico e="📍" />
                <span>{o.address}{o.landmark ? ` — ${o.landmark}` : ''}</span>
                <button className="link-btn" onClick={() => copy(`${o.address}${o.landmark ? ` — ${o.landmark}` : ''}`)}>نسخ</button>
              </div>
            ) : null}
            {o.mapUrl ? (
              <a className="contact-link" href={o.mapUrl} target="_blank" rel="noreferrer">
                <Ico e="🗺" /> افتح الموقع على الخريطة
              </a>
            ) : null}
            {!o.customerPhone && !o.address ? <span className="muted small">مفيش بيانات تواصل متسجلة</span> : null}
          </div>
        ) : !done ? (
          <div className="hint">
            <Ico e="ℹ" />
            <span>تليفون العميل وعنوانه هيظهروا أول ما يوافق على عرض السعر.</span>
          </div>
        ) : null}

        <div className="details">
          <Row e="👤" label="العميل">{name}</Row>
          <Row e="🧺" label="الخدمة">{o.serviceName ?? 'غسيل سجاد'}</Row>
          <Row e="📅" label="الميعاد">{dateTime(o.scheduledAt)}</Row>
          {!contact && o.distanceKm != null ? <Row e="📍" label="المسافة">على بعد {km(o.distanceKm)}</Row> : null}
          <Row e="🏷" label="السعر">
            {o.price != null ? money(o.price) : 'لسه مفيش عرض'}
            {o.quoteNote ? <small className="muted"> — «{o.quoteNote}»</small> : null}
          </Row>
          {o.discount > 0 && o.price != null ? (
            <>
              <Row e="🎟" label="كوبون العميل">− {money(o.discount)}</Row>
              <Row e="💵" label="هتحصّل من العميل"><b>{money(Math.max(o.price - o.discount, 0))}</b></Row>
            </>
          ) : null}
          {/* العمولة بتتثبت من السيرفر أول ما الطلب يتقبل — بنعرضها زي ما هي، مابنحسبهاش */}
          {o.commission != null && !cancelled ? <Row e="🧾" label="عمولة تاسكاية">{money(o.commission)}</Row> : null}
        </div>

        {err ? <div className="alert"><Ico e="⚠" />{err}</div> : null}
      </div>

      {/* ===== الإجراءات (ثابتة تحت) ===== */}
      {!done ? (
        <div className="dr-foot">
          {mode === 'quote' ? (
            <>
              <button className="btn ghost" onClick={() => go(null)} disabled={busy}>رجوع</button>
              <button className="btn primary grow" disabled={busy} onClick={submitQuote}>
                <Ico e="📨" /> {busy ? 'جاري الإرسال…' : `إرسال العرض${toNum(price) > 0 ? ` · ${money(toNum(price))}` : ''}`}
              </button>
            </>
          ) : mode === 'cancel' ? (
            <>
              <button className="btn ghost" onClick={() => go(null)} disabled={busy}>رجوع</button>
              <button
                className="btn danger grow"
                disabled={busy}
                onClick={() => {
                  if (!reason.trim()) return setErr('اكتب السبب');
                  void run(() => cancelOrder(o, reason), rejecting ? 'الطلب اترفض' : 'الطلب اتلغى');
                }}
              >
                {busy ? 'جاري…' : rejecting ? 'تأكيد الرفض' : 'تأكيد الإلغاء'}
              </button>
            </>
          ) : (
            <>
              {next ? (
                <button className="btn primary grow" disabled={busy} onClick={() => void run(() => setOrderStatus(o.id, next.to), next.label)}>
                  {busy ? <Ico e="⌛" className="spin" /> : <Ico e="📦" />} {next.label}
                </button>
              ) : null}
              {canQ ? (
                <button className={`btn ${fresh ? 'primary grow' : 'ghost'}`} onClick={() => go('quote')}>
                  <Ico e="🏷" /> {o.quoteRejectReason ? 'ابعت عرض جديد' : fresh ? 'ابعت عرض سعر' : waiting ? 'عرض بديل' : 'سعر بعد القياس'}
                </button>
              ) : null}
              {canCancel(o.status) ? (
                <button className="btn danger-ghost icon-only" onClick={() => go('cancel')} title={rejecting ? 'رفض الطلب' : 'إلغاء الطلب'} aria-label={rejecting ? 'رفض الطلب' : 'إلغاء الطلب'}>
                  <Ico e="🚫" />
                </button>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </aside>
  );
}
