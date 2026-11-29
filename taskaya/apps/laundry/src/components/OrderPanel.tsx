import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useUid } from '../lib/auth';
import { cancelOrder, confirmOrder, sendQuote, setOrderStatus, type Order } from '../lib/data';
import { dateTime, km, localPhone, money, toNum } from '../lib/format';
import { canCancel, canQuote, cancelStatusFor, isCancelled, isNew, isWaiting, NEXT } from '../lib/status';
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

export function OrderPanel({ o, onClose, onDone }: { o: Order; onClose: () => void; onDone: () => Promise<void> }) {
  const uid = useUid();
  const qc = useQueryClient();
  const [mode, setMode] = useState<Mode>(null);
  const [price, setPrice] = useState(o.price != null ? String(o.price) : '');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  // التليفون والعنوان بيرجعوا من السيرفر بس بعد ما الطلب يتقبل
  const contact = o.accepted || !!o.customerPhone || !!o.address;
  const next = NEXT[o.status];
  const fresh = isNew(o.status);
  const rejecting = cancelStatusFor(o.status) === 'rejected'; // رفض (pending) ولا إلغاء
  const waiting = isWaiting(o.status);
  const done = !next && !canQuote(o.status) && !canCancel(o.status);
  // قبل التأكيد: الاسم الأول بس
  const name = o.customerName ? (contact ? o.customerName : o.customerName.trim().split(/\s+/)[0]) : 'عميل';

  const go = (m: Mode) => {
    setErr('');
    setOk('');
    setMode(m);
  };
  const run = async (fn: () => Promise<string | null>, success: string) => {
    setErr('');
    setOk('');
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
    setOk(success);
  };

  return (
    <div className="glass panel">
      <div className="panel-head">
        <div>
          <div className="panel-title">
            طلب <span className="oc-num">#{o.number}</span>
          </div>
          <StatusBadge status={o.status} />
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="قفل">
          <Ico e="✕" />
        </button>
      </div>

      <div className="panel-body">
        <div className="request-box">
          <div className="rb-label"><Ico e="📝" /> طلب العميل</div>
          <p>{o.requestText?.trim() || 'العميل ماكتبش تفاصيل'}</p>
        </div>

        <div className="details">
          <Row e="🧺" label="الخدمة">{o.serviceName ?? 'غسيل سجاد'}</Row>
          <Row e="👤" label="العميل">{name}</Row>
          <Row e="📅" label="الميعاد">{dateTime(o.scheduledAt)}</Row>
          <Row e="🕒" label="وصل">{dateTime(o.createdAt)}</Row>
          {!contact && o.distanceKm != null ? <Row e="📍" label="المسافة">على بعد {km(o.distanceKm)}</Row> : null}
          <Row e="🏷" label="السعر">
            {o.price != null ? money(o.price) : o.needsQuote ? 'محتاج عرض سعر' : '—'}
            {o.quoteNote ? <small className="muted"> — «{o.quoteNote}»</small> : null}
          </Row>
          {/* العمولة بتتثبت من السيرفر أول ما الطلب يتقبل — بنعرضها زي ما هي، مابنحسبهاش */}
          {o.commission != null && !isCancelled(o.status) ? <Row e="🧾" label="عمولة تاسكاية">{money(o.commission)}</Row> : null}
        </div>

        {/* تليفون وعنوان العميل: بعد التأكيد بس */}
        {contact ? (
          <div className="contact">
            <div className="rb-label"><Ico e="🛡" /> بيانات التواصل</div>
            {o.customerPhone ? (
              <a className="contact-row" href={`tel:${o.customerPhone}`} dir="ltr">
                <Ico e="📞" />
                {localPhone(o.customerPhone)}
              </a>
            ) : null}
            {o.address ? (
              <div className="contact-row">
                <Ico e="📍" />
                <span>{o.address}{o.landmark ? ` — ${o.landmark}` : ''}</span>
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
            تليفون العميل وعنوانه هيظهروا أول ما الطلب يتأكد.
          </div>
        ) : null}

        {waiting ? (
          <div className="hint accent">
            <Ico e="⏳" />
            عرضك ({money(o.price)}) مستني موافقة العميل. لو رفض هيرجعلك بالسبب — وتقدر تبعت عرض بديل دلوقتي.
          </div>
        ) : null}

        {o.quoteRejectReason && canQuote(o.status) ? (
          <div className="hint danger">
            <Ico e="⚠" />
            العميل رفض عرض السعر: «{o.quoteRejectReason}»
          </div>
        ) : null}

        {o.cancelReason && isCancelled(o.status) ? (
          <div className="hint danger">
            <Ico e="🚫" />
            سبب الإلغاء: {o.cancelReason}
          </div>
        ) : null}

        {ok ? <div className="ok-msg"><Ico e="✅" />{ok}</div> : null}

        {/* ===== الإجراءات ===== */}
        {mode === null && !done ? (
          <div className="actions">
            {o.canConfirmDirect ? (
              <button className="btn primary" disabled={busy} onClick={() => void run(() => confirmOrder(o.id), 'الطلب اتأكد')}>
                <Ico e="✅" /> قبول وتأكيد بالسعر ده
              </button>
            ) : null}
            {canQuote(o.status) ? (
              <button className={`btn ${fresh && !o.canConfirmDirect ? 'primary' : 'ghost'}`} onClick={() => go('quote')}>
                <Ico e="🏷" /> {o.quoteRejectReason ? 'ابعت عرض جديد' : fresh ? 'ابعت عرض سعر' : waiting ? 'ابعت عرض بديل' : 'عرض سعر جديد (بعد القياس)'}
              </button>
            ) : null}
            {next ? (
              <button className="btn primary" disabled={busy} onClick={() => void run(() => setOrderStatus(o.id, next.to), 'الطلب اتنقل للمرحلة الجاية')}>
                <Ico e="📦" /> {next.label}
              </button>
            ) : null}
            {canCancel(o.status) ? (
              <button className="btn danger-ghost" onClick={() => go('cancel')}>
                <Ico e="🚫" /> {rejecting ? 'رفض الطلب' : 'إلغاء الطلب'}
              </button>
            ) : null}
          </div>
        ) : null}

        {mode === 'quote' ? (
          <div className="form-box">
            <div className="rb-label"><Ico e="🏷" /> عرض سعر</div>
            <label className="field">
              <span>السعر (جنيه)</span>
              <input inputMode="decimal" dir="ltr" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0" autoFocus />
            </label>
            <label className="field">
              <span>ملاحظة للعميل (اختياري)</span>
              <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلاً: السعر لـ ٣ سجاجيد مقاس ٢×٣ شامل الاستلام والتوصيل" />
            </label>
            <p className="muted small">
              {fresh ? 'العميل هيوصله العرض ويوافق أو يرفض.' : 'الطلب هيستنى موافقة العميل على السعر الجديد قبل ما تكمّل.'}
            </p>
            <div className="btn-row">
              <button className="btn ghost" onClick={() => go(null)} disabled={busy}>رجوع</button>
              <button
                className="btn primary"
                disabled={busy}
                onClick={() => {
                  const n = toNum(price);
                  if (!(n > 0)) return setErr('اكتب سعر صحيح');
                  void run(() => sendQuote(o.id, n, note), 'عرض السعر اتبعت للعميل');
                }}
              >
                <Ico e="📨" /> {busy ? 'جاري الإرسال…' : 'إرسال العرض'}
              </button>
            </div>
          </div>
        ) : null}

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
            <div className="btn-row">
              <button className="btn ghost" onClick={() => go(null)} disabled={busy}>رجوع</button>
              <button
                className="btn danger"
                disabled={busy}
                onClick={() => {
                  if (!reason.trim()) return setErr('اكتب السبب');
                  void run(() => cancelOrder(o, reason), rejecting ? 'الطلب اترفض' : 'الطلب اتلغى');
                }}
              >
                {busy ? 'جاري…' : rejecting ? 'تأكيد الرفض' : 'تأكيد الإلغاء'}
              </button>
            </div>
          </div>
        ) : null}

        {err ? <div className="alert"><Ico e="⚠" />{err}</div> : null}
      </div>
    </div>
  );
}
