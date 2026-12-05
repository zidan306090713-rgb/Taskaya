import { useAuth as useAuthPw } from '../lib/auth';
import { SkText } from './Skeleton';
import { genPassword, setProviderPassword } from '../lib/newProvider';
import { Ico } from './Ico';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useAuth } from '../lib/auth';
import { fmtDate, friendlyError, money, PRICING } from '../lib/bookings';
import { awayActive, P_ACTIONS, P_STATUS, updateProvider, type PAction, type Provider } from '../lib/providers';
import { opsFrom, opsPatch, type Ops } from '../lib/laundryOps';
import LaundryOps from './LaundryOps';
import { fetchProviderReviews, setReviewHidden } from '../lib/reviews';

export function ProviderLogo({ p, size }: { p: Provider; size: number }) {
  if (p.logo_url) return <img className="plogo" src={p.logo_url} alt="" style={{ width: size, height: size }} />;
  return (
    <div className="plogo plogo-letter" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {p.business_name.trim().replace(/^ال/, '').charAt(0)}
    </div>
  );
}

const FLAGS = [
  { key: 'is_verified', label: 'موثّق', hint: 'علامة توثيق جنب الاسم' },
  { key: 'is_featured', label: 'مميز', hint: 'يظهر في الأول في التطبيق' },
  { key: 'is_available', label: 'متاح', hint: 'يقدر يستقبل طلبات جديدة' },
] as const;

export default function ProviderModal({ p, onClose }: { p: Provider; onClose: () => void }) {
  const qc = useQueryClient();
  const canEdit = useAuth().can('providers', true);
  const [name, setName] = useState(p.business_name);
  const [desc, setDesc] = useState(p.description ?? '');
  const [addr, setAddr] = useState(p.business_address ?? '');
  const [ask, setAsk] = useState<PAction | null>(null);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);
  const [ops, setOps] = useState<Ops>(() => opsFrom(p));
  const [opsSaved, setOpsSaved] = useState(false);
  const [opsErr, setOpsErr] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const m = useMutation({
    mutationFn: (patch: Record<string, unknown>) => updateProvider(p.id, patch),
    onSuccess: () => {
      setAsk(null);
      setReason('');
      void qc.invalidateQueries({ queryKey: ['providers'] });
      void qc.invalidateQueries({ queryKey: ['stats'] });
    },
    onError: (e) => setErr(friendlyError(e)),
  });

  // حفظ "الموقع والتشغيل" لوحده (رسالة الخطأ تظهر جنب الزرار)
  const opsM = useMutation({
    mutationFn: (patch: Record<string, unknown>) => updateProvider(p.id, patch),
    onSuccess: () => {
      setOpsSaved(true);
      setTimeout(() => setOpsSaved(false), 1500);
      void qc.invalidateQueries({ queryKey: ['providers'] });
    },
    onError: (e) => setOpsErr(friendlyError(e)),
  });

  const runStatus = (a: PAction) => {
    setErr('');
    if (a.needsReason) return setAsk(a);
    m.mutate({ status: a.to, rejection_reason: a.to === 'approved' ? null : p.rejection_reason });
  };

  const saveInfo = () => {
    setErr('');
    if (!name.trim()) return setErr('اسم النشاط مطلوب');
    m.mutate(
      { business_name: name.trim(), description: desc.trim() || null, business_address: addr.trim() || null },
      { onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 1500); } },
    );
  };

  const saveOps = () => {
    setOpsErr('');
    const r = opsPatch(ops);
    if ('error' in r) return setOpsErr(r.error);
    opsM.mutate(r.patch);
  };

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()}>
        <header className="drawer-head pm-head" style={p.cover_url ? { backgroundImage: `linear-gradient(135deg, var(--head-a), var(--head-b)), url(${p.cover_url})` } : undefined}>
          <ProviderLogo p={p} size={56} />
          <div>
            <div className="drawer-title">{p.business_name}</div>
            <div className="muted small">انضم {fmtDate(p.created_at)} · <Ico e="★" /> {Number(p.rating_avg).toFixed(1)} ({p.rating_count} تقييم)</div>
          </div>
          <span className={`badge t-${P_STATUS[p.status].tone}`}>{P_STATUS[p.status].label}</span>
          <button className="icon-btn" onClick={onClose} aria-label="إغلاق"><Ico e="✕" /></button>
        </header>

        <div className="drawer-scroll">
        <fieldset className="drawer-body" disabled={!canEdit}>
          <section className="section">
            <div className="kv">
              <span>صاحب الحساب</span>
              <b>{p.owner?.full_name || '—'}</b>
              <span>الموبايل</span>
              <b dir="ltr">{p.owner?.phone ? <a href={`tel:${p.owner.phone}`}>{p.owner.phone}</a> : '—'}</b>
              <span>الإيميل</span>
              <b dir="ltr">{p.owner?.email || '—'}</b>
            </div>
            {p.rejection_reason && p.status === 'rejected' ? <p className="note danger">سبب الرفض: {p.rejection_reason}</p> : null}
          </section>

          <PasswordSection id={p.id} phone={p.owner?.phone ?? null} />

          {err ? <div className="alert">{err}</div> : null}

          <section className="section">
            <h3>الحالة</h3>
            {ask ? (
              <div className="reason">
                <label className="field">
                  سبب الرفض (هيظهر للمغسلة)
                  <textarea className="inp" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
                </label>
                <div className="actions">
                  <button className="btn btn-neutral" disabled={m.isPending} onClick={() => setAsk(null)}>رجوع</button>
                  <button
                    className="btn btn-danger"
                    disabled={m.isPending || !reason.trim()}
                    onClick={() => m.mutate({ status: ask.to, rejection_reason: reason.trim() })}
                  >
                    تأكيد {ask.label}
                  </button>
                </div>
              </div>
            ) : (
              <div className="actions">
                {P_ACTIONS[p.status].map((a) => (
                  <button key={a.to} className={`btn btn-${a.kind}`} disabled={m.isPending} onClick={() => runStatus(a)}>
                    {a.label}
                  </button>
                ))}
              </div>
            )}

            {awayActive(p) ? (
              <div className="away-note">
                <span><Ico e="⏳" /> مقفولة لحد <b>{fmtDate(p.away_until)}</b></span>
                <button className="btn btn-neutral" disabled={m.isPending} onClick={() => { setErr(''); m.mutate({ away_until: null }); }}>افتح دلوقتي</button>
              </div>
            ) : null}

            <div className="flags">
              {FLAGS.map((f) => (
                <label key={f.key} className="flag">
                  <div>
                    <b>{f.label}</b>
                    <div className="muted small">{f.hint}</div>
                  </div>
                  <input
                    type="checkbox"
                    className="switch"
                    checked={p[f.key]}
                    disabled={m.isPending}
                    onChange={(e) => { setErr(''); m.mutate({ [f.key]: e.target.checked }); }}
                  />
                </label>
              ))}
            </div>
          </section>

          <section className="section">
            <h3>بيانات النشاط</h3>
            <label className="field">
              اسم النشاط
              <input className="inp" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="field">
              العنوان
              <input className="inp" value={addr} onChange={(e) => setAddr(e.target.value)} />
            </label>
            <label className="field">
              الوصف
              <textarea className="inp" rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} />
            </label>
            <button className="btn btn-neutral" disabled={m.isPending} onClick={saveInfo}>{saved ? 'اتحفظ ✓' : 'حفظ البيانات'}</button>
          </section>

          <section className="section full">
            <h3>الموقع والتشغيل</h3>
            <LaundryOps v={ops} onChange={(patch) => { setOpsErr(''); setOps((o) => ({ ...o, ...patch })); }} disabled={!canEdit} />
            {opsErr ? <div className="alert">{opsErr}</div> : null}
            <button className="btn btn-primary" disabled={opsM.isPending} onClick={saveOps}>{opsM.isPending ? 'جاري الحفظ…' : opsSaved ? 'اتحفظ ✓' : 'حفظ الموقع والتشغيل'}</button>
          </section>

          <ReviewsSection id={p.id} />

          <section className="section full">
            <h3>الخدمات ({p.services.length})</h3>
            {p.services.length === 0 ? (
              <p className="muted">لسه مضافش خدمات</p>
            ) : (
              <div className="svc-list">
                {p.services.map((s) => (
                  <div key={s.id} className={`svc${s.is_active ? '' : ' off'}`}>
                    <div>
                      <b>{s.title || s.service?.name_ar || '—'}</b>
                      <div className="muted small">{s.service?.name_ar} · {PRICING[s.pricing_model] ?? s.pricing_model}</div>
                    </div>
                    <span className="num">{s.pricing_model === 'custom_quote' ? 'بعرض سعر' : money(s.base_price)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </fieldset>
        </div>
      </aside>
    </div>
  );
}

// دخول التطبيق: المالك يحط كلمة سر جديدة للمغسلة (بيدخل برقمه + كلمة السر زي العميل)
function PasswordSection({ id, phone }: { id: string; phone: string | null }) {
  const isOwner = useAuthPw().admin?.role === 'admin';
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  if (!isOwner) return null;

  const save = async () => {
    setErr('');
    setDone('');
    setCopied(false);
    if (pw.length < 8) return setErr('كلمة السر لازم 8 حروف على الأقل');
    setBusy(true);
    try {
      await setProviderPassword(id, pw);
      setDone(pw);
      setPw('');
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };
  const copy = () => {
    void navigator.clipboard.writeText('الرقم: +' + (phone ?? '') + '\nكلمة السر: ' + done);
    setCopied(true);
  };

  return (
    <section className="section full pw-sec">
      <div className="pw-info">
        <span className="pw-ic"><Ico e="🔒" /></span>
        <div>
          <h3>دخول التطبيق</h3>
          <div className="muted small">بيدخل برقمه{phone ? <> <b dir="ltr">+{phone}</b></> : null} وكلمة سر</div>
        </div>
      </div>
      <div className="pw-form">
        <input className="inp" dir="ltr" placeholder="كلمة سر جديدة (8 حروف على الأقل)" value={pw}
          onChange={(e) => { setPw(e.target.value); setErr(''); }} />
        <button type="button" className="btn btn-neutral pw-dice" title="كلمة سر عشوائية" onClick={() => { setPw(genPassword()); setErr(''); }}>
          <Ico e="🎲" />
        </button>
        <button type="button" className="btn btn-primary" disabled={busy || !pw} onClick={() => void save()}>{busy ? '…' : 'تعيين'}</button>
      </div>
      {err ? <div className="alert pw-msg">{err}</div> : null}
      {done ? (
        <div className="pw-done">
          <Ico e="✅" />
          <span>اتغيرت — كلمة السر الجديدة:</span>
          <b dir="ltr">{done}</b>
          <button type="button" className="btn btn-neutral" onClick={copy}>{copied ? 'اتنسخت ✓' : 'نسخ بيانات الدخول'}</button>
        </div>
      ) : null}
    </section>
  );
}

// التقييمات: آخر 20 (المخفية باهتة) + إخفاء/إظهار — المتوسط بيتحسب تاني على السيرفر
function ReviewsSection({ id }: { id: string }) {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ['provider-reviews', id], queryFn: () => fetchProviderReviews(id) });
  const [err, setErr] = useState('');
  const t = useMutation({
    mutationFn: (v: { id: string; hidden: boolean }) => setReviewHidden(v.id, v.hidden),
    onSuccess: () => {
      setErr('');
      void qc.invalidateQueries({ queryKey: ['provider-reviews', id] });
      void qc.invalidateQueries({ queryKey: ['providers'] });
    },
    onError: (e) => setErr(friendlyError(e)),
  });

  return (
    <section className="section full">
      <h3>التقييمات {data ? `(${data.length})` : ''}</h3>
      {isLoading ? (
        <div className="rv-list" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="rv">
              <div className="rv-top">
                <SkText w={78} />
                <b><SkText w={70} /></b>
                <span className="muted small"><SkText w={90} /></span>
              </div>
              <p className="rv-comment"><SkText w={`${70 - i * 12}%`} /></p>
            </div>
          ))}
        </div>
      ) : null}
      {error ? <div className="alert">تعذّر تحميل التقييمات: {friendlyError(error)}</div> : null}
      {err ? <div className="alert">{err}</div> : null}
      {data && data.length === 0 ? <p className="muted">لسه مفيش تقييمات</p> : null}
      <div className="rv-list">
        {(data ?? []).map((r) => (
          <div key={r.id} className={`rv${r.is_hidden ? ' hidden' : ''}`}>
            <div className="rv-top">
              <span className="rv-stars" aria-label={`${r.rating} من 5`}>
                {[1, 2, 3, 4, 5].map((n) => <Ico key={n} e="★" className={n <= r.rating ? 'on' : ''} />)}
              </span>
              <b>{r.first_name || 'عميل'}</b>
              <span className="muted small">{fmtDate(r.created_at)}</span>
              {r.is_hidden ? <span className="badge t-gray"><Ico e="🙈" /> مخفي</span> : null}
              <button
                type="button"
                className="mini rv-toggle"
                disabled={t.isPending}
                onClick={() => t.mutate({ id: r.id, hidden: !r.is_hidden })}
              >
                {r.is_hidden ? 'إظهار' : 'إخفاء'}
              </button>
            </div>
            {r.comment ? <p className="rv-comment">{r.comment}</p> : null}
          </div>
        ))}
      </div>
    </section>
  );
}
