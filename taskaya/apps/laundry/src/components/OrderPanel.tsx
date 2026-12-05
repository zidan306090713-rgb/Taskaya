import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useUid } from '../lib/auth';
import { cancelOrder, couponOff, rateCustomer, sendQuote, setOrderStatus, type Coupon, type Order } from '../lib/data';
import { ago, dateTime, km, localPhone, money, toNum } from '../lib/format';
import { useLaundry } from '../lib/queries';
import { canCancel, canQuote, cancelStatusFor, isCancelled, isNew, isWaiting, NEXT, statusOf, stepIndex, STEPS } from '../lib/status';
import { useToast } from '../lib/toast';
import { Ico } from './Ico';
import { CustomerRatingChip, RateCustomerForm, Stars } from './Rating';

type Mode = null | 'quote' | 'cancel';

const REASONS = ['مش متاحين في الميعاد ده', 'العنوان خارج منطقة شغلنا', 'مش هنقدر ننضف النوع ده', 'العميل طلب الإلغاء'];

const pct = (n: number) => `${n.toLocaleString('ar-EG')}٪`;
const couponText = (c: Coupon) =>
  c.type === 'percent' ? `خصم ${pct(c.value)}${c.max != null ? ` (بحد أقصى ${money(c.max)})` : ''}` : `خصم ${money(c.value)}`;

// شريط المراحل جوه الهيدر: عرض السعر → مؤكد → الاستلام → التنظيف → جاهز → التوصيل → اتسلّم
function Stepper({ status }: { status: string }) {
  const at = stepIndex(status);
  const all = status === 'completed';
  return (
    <ol className="od-steps" aria-label="مراحل الطلب">
      {STEPS.map((s, i) => (
        <li key={s.key} className={i < at || all ? 'done' : i === at ? 'now' : ''}>
          <span className="os-dot">{i < at || all ? <Ico e="✓" size={11} /> : null}</span>
          <span className="os-label">{s.ar}</span>
        </li>
      ))}
    </ol>
  );
}

function Line({ label, hint, tone, children }: { label: ReactNode; hint?: ReactNode; tone?: 'ok' | 'accent' | 'muted' | 'strong'; children: ReactNode }) {
  return (
    <div className={`bl${tone ? ` ${tone}` : ''}`}>
      <span className="bl-label">
        {label}
        {hint ? <small>{hint}</small> : null}
      </span>
      <span className="bl-val">{children}</span>
    </div>
  );
}

// ===== الحساب: كل جنيه واضح — العميل بيدفع كام، وانت بيفضلك كام =====
function Bill({ o, onQuote }: { o: Order; onQuote: (() => void) | null }) {
  if (o.price == null) {
    return (
      <section className="od-card bill-empty">
        <span className="be-ic"><Ico e="🏷" size={22} /></span>
        <div>
          <b>لسه مفيش سعر</b>
          <p>اقرا طلب العميل وابعتله عرض سعر — أول ما يوافق الطلب يتأكد.</p>
        </div>
        {onQuote ? <button className="btn primary sm" onClick={onQuote}><Ico e="🏷" /> ابعت عرض</button> : null}
      </section>
    );
  }

  const cancelled = isCancelled(o.status);
  const price = o.price;
  const off = Math.min(o.discount, price);
  const cash = Math.max(price - off, 0);
  const fee = o.commission;
  const net = fee != null ? price - fee : null;
  const settle = fee != null ? Math.round((fee - off) * 100) / 100 : null; // موجب = عليك لتاسكاية · سالب = ليك عند تاسكاية
  const waiting = isWaiting(o.status);
  const lastQuote = isNew(o.status);

  const heroLabel = cancelled ? 'الطلب اتلغى — مفيش تحصيل' : waiting ? 'لو العميل وافق هتحصّل منه' : lastQuote ? 'آخر عرض بعته' : 'هتحصّل من العميل كاش';

  return (
    <section className={`od-card bill${cancelled ? ' void' : ''}`}>
      <div className="od-sec"><Ico e="🧾" /> الحساب</div>

      <div className="bill-hero">
        <span className="bh-label">{heroLabel}</span>
        <strong className="bh-amount">{money(cancelled ? price : cash)}</strong>
        {off > 0 && !cancelled ? (
          <span className="bh-sub">
            بدل <s>{money(price)}</s> · العميل استخدم كوبون
          </span>
        ) : null}
      </div>

      <div className="bill-block">
        <Line label="سعر الخدمة" hint={o.quoteNote ? `«${o.quoteNote}»` : undefined}>{money(price)}</Line>
        {off > 0 ? (
          <Line tone="accent" label={<>كوبون العميل <em className="tag">على حساب تاسكاية</em></>} hint={o.coupon ? couponText(o.coupon) : undefined}>
            − {money(off)}
          </Line>
        ) : null}
        <Line tone="strong" label="العميل هيدفع">{money(cash)}</Line>
      </div>

      {!cancelled ? (
        <>
          <div className="bill-split"><span>حسابك انت</span></div>
          <div className="bill-block">
            <Line label="هتاخد من العميل كاش">{money(cash)}</Line>
            {off > 0 ? <Line tone="ok" label="تاسكاية هتعوّضك الكوبون">+ {money(off)}</Line> : null}
            <Line tone="muted" label={`عمولة تاسكاية${o.commissionRate != null && fee != null ? ` (${pct(o.commissionRate)})` : ''}`}>
              {fee != null ? `− ${money(fee)}` : 'بتتحسب لما العميل يوافق'}
            </Line>
          </div>
          <div className="bill-net">
            <span>صافي ليك</span>
            <strong>{net != null ? money(net) : `${money(price)} ناقص العمولة`}</strong>
          </div>
          {settle != null && settle !== 0 ? (
            <div className={`bill-settle${settle < 0 ? ' in' : ''}`}>
              <Ico e="⇄" />
              <span>
                في التسوية الأسبوعية {settle < 0 ? <>تاسكاية هتحوّلك <b>{money(-settle)}</b></> : <>هتدفع لتاسكاية <b>{money(settle)}</b></>}
                {off > 0 ? <small> (تعويض الكوبون {money(off)} ناقص العمولة {money(fee)})</small> : null}
              </span>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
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
  const st = statusOf(o.status);
  const name = o.customerName ? (contact ? o.customerName : o.customerName.trim().split(/\s+/)[0]) : 'عميل';
  const wa = o.customerPhone ? `https://wa.me/${o.customerPhone.replace(/\D/g, '')}` : null;
  const fullAddr = o.address ? `${o.address}${o.landmark ? ` — ${o.landmark}` : ''}` : '';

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

  const qn = toNum(price) > 0 ? toNum(price) : 0;
  const qOff = couponOff(o.coupon, qn);

  return (
    <aside className="drawer od" role="dialog" aria-label={`طلب رقم ${o.number}`}>
      {/* ===== الهيدر: نفس هيدر التطبيق (تدرّج + لمعة) ===== */}
      <header className="od-hero">
        <div className="od-top">
          <div className="od-title">
            <span className="od-eyebrow"><Ico e="🕒" /> وصل {ago(o.createdAt)}</span>
            <h2>طلب <span className="num">#{o.number}</span></h2>
          </div>
          <button className="od-close" onClick={onClose} aria-label="قفل (Esc)" title="قفل (Esc)">
            <Ico e="✕" />
          </button>
        </div>
        <div className="od-pills">
          <span className="od-pill status"><i style={{ background: st.color }} />{st.ar}</span>
          <span className="od-pill"><Ico e="🧺" />{o.serviceName ?? 'غسيل سجاد'}</span>
          {o.scheduledAt ? <span className="od-pill"><Ico e="📅" />{dateTime(o.scheduledAt)}</span> : null}
        </div>
        {cancelled ? (
          <div className="od-cancelled">
            <Ico e="🚫" />
            <span>{o.status === 'rejected' ? 'الطلب اترفض' : 'الطلب اتلغى'}{o.cancelReason ? ` — ${o.cancelReason}` : ''}</span>
          </div>
        ) : (
          <Stepper status={o.status} />
        )}
      </header>

      <div className="od-body">
        {waiting ? (
          <div className="od-note accent">
            <Ico e="⏳" />
            <span>عرضك ({money(o.price)}) مستني موافقة العميل. لو رفض هيرجعلك بالسبب — وتقدر تبعت عرض بديل دلوقتي.</span>
          </div>
        ) : null}
        {o.quoteRejectReason && canQ ? (
          <div className="od-note danger">
            <Ico e="⚠" />
            <span>العميل رفض عرض السعر: «{o.quoteRejectReason}»</span>
          </div>
        ) : null}

        {/* ===== طلب العميل ===== */}
        <section className="od-card od-req">
          <div className="od-sec"><Ico e="📝" /> العميل كاتب</div>
          <p>{o.requestText?.trim() || 'العميل ماكتبش تفاصيل'}</p>
        </section>

        {/* ===== عرض السعر ===== */}
        {mode === 'quote' ? (
          <section className="od-card od-form">
            <div className="od-sec"><Ico e="🧮" /> عرض سعر</div>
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
              <span>سعر الخدمة (جنيه)</span>
              <input
                inputMode="decimal"
                dir="ltr"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') submitQuote(); }}
                placeholder="0"
              />
            </label>
            {qn > 0 ? (
              <div className="qp">
                <Line label="العميل هيشوف سعر">{money(qn)}</Line>
                {o.coupon ? (
                  <>
                    <Line tone="accent" label={<>كوبونه <em className="tag">على حساب تاسكاية</em></>} hint={couponText(o.coupon)}>− {money(qOff)}</Line>
                    <Line tone="strong" label="هيدفعلك كاش">{money(qn - qOff)}</Line>
                    <p className="qp-note"><Ico e="🛡" /> تاسكاية هتعوّضك {money(qOff)} في التسوية — فلوسك مش بتتأثر بالكوبون.</p>
                  </>
                ) : null}
              </div>
            ) : null}
            <label className="field">
              <span>ملاحظة للعميل (اختياري)</span>
              <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلاً: شامل الاستلام والتوصيل، والسعر النهائي بعد القياس" />
            </label>
            <p className="muted small">
              {fresh ? 'العميل هيوصله العرض ويوافق أو يرفض.' : 'الطلب هيستنى موافقة العميل على السعر الجديد قبل ما تكمّل.'}
            </p>
          </section>
        ) : null}

        {/* ===== الإلغاء / الرفض ===== */}
        {mode === 'cancel' ? (
          <section className="od-card od-form danger">
            <div className="od-sec"><Ico e="🚫" /> {rejecting ? 'سبب الرفض' : 'سبب الإلغاء'}</div>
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
          </section>
        ) : null}

        {/* ===== الحساب ===== */}
        {mode !== 'quote' ? <Bill o={o} onQuote={canQ && !done ? () => go('quote') : null} /> : null}

        {/* ===== العميل ===== */}
        <section className="od-card od-cust">
          <div className="oc-head">
            <span className="oc-avatar">{name.trim().charAt(0) || '؟'}</span>
            <div className="oc-who">
              <b>{contact ? (o.customerName ?? 'العميل') : name}</b>
              <small>{contact ? <><Ico e="🛡" size={13} /> بيانات التواصل ظاهرة ليك</> : <><Ico e="🔒" size={13} /> التليفون والعنوان بيظهروا أول ما يوافق على السعر</>}</small>
            </div>
            <CustomerRatingChip avg={o.customerRating} count={o.customerRatingCount} />
            {!contact && o.distanceKm != null ? <span className="oc-dist"><Ico e="📍" />{km(o.distanceKm)}</span> : null}
          </div>
          {contact ? (
            <>
              {o.customerPhone ? (
                <div className="oc-phone">
                  <bdi dir="ltr">{localPhone(o.customerPhone)}</bdi>
                  <div className="oc-btns">
                    <a className="btn ghost sm" href={`tel:${o.customerPhone}`}><Ico e="📞" /> اتصال</a>
                    {wa ? <a className="btn ghost sm" href={wa} target="_blank" rel="noreferrer"><Ico e="💬" /> واتساب</a> : null}
                    <button className="btn ghost sm icon-only" onClick={() => copy(localPhone(o.customerPhone!))} title="نسخ الرقم" aria-label="نسخ الرقم"><Ico e="📄" /></button>
                  </div>
                </div>
              ) : null}
              {o.address ? (
                <div className="oc-addr">
                  <Ico e="📍" />
                  <span>{fullAddr}</span>
                  <button className="link-btn" onClick={() => copy(fullAddr)}>نسخ</button>
                </div>
              ) : null}
              {o.mapUrl ? (
                <a className="oc-map" href={o.mapUrl} target="_blank" rel="noreferrer"><Ico e="🗺" /> افتح الموقع على الخريطة</a>
              ) : null}
              {!o.customerPhone && !o.address ? <span className="muted small">مفيش بيانات تواصل متسجلة</span> : null}
            </>
          ) : null}
        </section>

        {/* ===== التقييم في الاتجاهين — بعد التسليم بس ===== */}
        {o.status === 'completed' ? (
          <section className="od-card od-rate">
            <div className="od-sec"><Ico e="⭐" /> التقييم</div>
            {o.reviewRating != null ? (
              <div className="rv">
                <span>العميل قيّمك <Stars value={o.reviewRating} /></span>
                {o.reviewComment ? <p>«{o.reviewComment}»</p> : null}
              </div>
            ) : (
              <span className="muted small">العميل لسه ماقيّمكش على الطلب ده.</span>
            )}
            {o.myRating != null ? (
              <div className="rv">
                <span>انت قيّمت العميل <Stars value={o.myRating} /></span>
                {o.myComment ? <p>«{o.myComment}»</p> : null}
              </div>
            ) : (
              <>
                <b>قيّم العميل</b>
                <RateCustomerForm busy={busy} onSubmit={(r, cm) => void run(() => rateCustomer(o.id, r, cm), 'تقييمك اتحفظ — شكرًا')} />
              </>
            )}
          </section>
        ) : null}

        {err ? <div className="alert"><Ico e="⚠" />{err}</div> : null}
      </div>

      {/* ===== الإجراءات (ثابتة تحت) ===== */}
      {!done ? (
        <div className="od-foot">
          {mode === 'quote' ? (
            <>
              <button className="btn ghost" onClick={() => go(null)} disabled={busy}>رجوع</button>
              <button className="btn primary grow" disabled={busy} onClick={submitQuote}>
                <Ico e="📨" /> {busy ? 'جاري الإرسال…' : `إرسال العرض${qn > 0 ? ` · ${money(qn)}` : ''}`}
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
