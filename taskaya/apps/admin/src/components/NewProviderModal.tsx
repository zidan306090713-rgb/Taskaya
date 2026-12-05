import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { emptyOps, opsPatch, type Ops } from '../lib/laundryOps';
import { createProvider, fetchCarpetServiceId, genPassword, toE164, uploadImage } from '../lib/newProvider';
import { updateProvider } from '../lib/providers';
import { Ico } from './Ico';
import LaundryOps from './LaundryOps';

const STEPS = ['الحساب', 'بيانات المغسلة', 'الموقع والأسعار'];
const MAX_IMG = 3 * 1024 * 1024;

function usePreview(file: File | null) {
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return url;
}

export default function NewProviderModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const carpet = useQuery({ queryKey: ['carpet-service-id'], queryFn: fetchCarpetServiceId, staleTime: Infinity });

  const [step, setStep] = useState(0);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<{ name: string; warn: string } | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState(() => genPassword());
  const [copied, setCopied] = useState(false);
  const [bizName, setBizName] = useState('');
  const [desc, setDesc] = useState('');
  const [addr, setAddr] = useState('');
  const [verified, setVerified] = useState(true);
  const [featured, setFeatured] = useState(false);
  const [logo, setLogo] = useState<File | null>(null);
  const [cover, setCover] = useState<File | null>(null);
  const logoUrl = usePreview(logo);
  const coverUrl = usePreview(cover);
  const [ops, setOps] = useState<Ops>(emptyOps);

  // التحقق من كل خطوة
  const check = (i: number): string => {
    if (i === 0) {
      if (fullName.trim().split(/\s+/).filter(Boolean).length < 3) return 'اكتب اسم صاحب المغسلة ثلاثي';
      if (!toE164(phone)) return 'رقم الموبايل مش صح — مثال: 01012345678';
      if (password.length < 8) return 'كلمة السر لازم 8 حروف على الأقل';
    }
    if (i === 1 && !bizName.trim()) return 'اكتب اسم المغسلة';
    if (i === 2) {
      const r = opsPatch(ops);
      if ('error' in r) return r.error;
    }
    return '';
  };

  const create = useMutation({
    mutationFn: async () => {
      for (let i = 0; i < STEPS.length; i++) {
        const e = check(i);
        if (e) {
          setStep(i);
          throw new Error(e);
        }
      }
      const r = opsPatch(ops);
      if ('error' in r) throw new Error(r.error);
      const serviceId = carpet.data ?? (await fetchCarpetServiceId());
      const [logo_url, cover_url] = await Promise.all([
        logo ? uploadImage(logo, 'logo') : Promise.resolve(null),
        cover ? uploadImage(cover, 'cover') : Promise.resolve(null),
      ]);
      const id = await createProvider({
        full_name: fullName.trim().replace(/\s+/g, ' '),
        phone: toE164(phone) as string,
        password,
        business_name: bizName.trim(),
        description: desc.trim() || null,
        business_address: addr.trim() || null,
        logo_url,
        cover_url,
        is_verified: verified,
        is_featured: featured,
        services: [{ service_id: serviceId, pricing_model: 'custom_quote', base_price: null, duration: null }],
        areas: [],
      });
      // الحساب اتعمل — لو حفظ الموقع فشل منرجعش خطأ، نقول له يكمّله من درج المغسلة
      try {
        await updateProvider(id, r.patch);
        return '';
      } catch (e) {
        return 'المغسلة اتعملت بس الموقع والأسعار ماتحفظوش (' + (e as Error).message + ') — افتحها من القائمة وكمّلهم.';
      }
    },
    onSuccess: (warn) => {
      void qc.invalidateQueries({ queryKey: ['providers'] });
      void qc.invalidateQueries({ queryKey: ['stats'] });
      setDone({ name: bizName.trim(), warn });
    },
    onError: (e) => setErr((e as Error).message),
  });
  const busy = create.isPending;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const next = () => {
    const e = check(step);
    setErr(e);
    if (!e) setStep(step + 1);
  };

  const onImg = (set: (f: File | null) => void) => (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return setErr('اختار صورة بس');
    if (file.size > MAX_IMG) return setErr('الصورة أكبر من 3 ميجا');
    setErr('');
    set(file);
  };

  const last = step === STEPS.length - 1;

  return (
    <div className="drawer-overlay" onClick={busy ? undefined : onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()}>
        <header className="drawer-head">
          <div>
            <div className="drawer-title">مغسلة جديدة</div>
            <div className="muted small">{done ? 'تم الإنشاء' : `الخطوة ${step + 1} من ${STEPS.length} — ${STEPS[step]}`}</div>
          </div>
          <button className="icon-btn" onClick={onClose} disabled={busy} aria-label="إغلاق"><Ico e="✕" /></button>
        </header>

        {!done ? (
          <div className="stepper">
            {STEPS.map((s, i) => (
              <button
                key={s}
                className={`step${i === step ? ' on' : ''}${i < step ? ' done' : ''}`}
                disabled={i >= step || busy}
                onClick={() => {
                  setErr('');
                  setStep(i);
                }}
              >
                <span>{i < step ? '✓' : i + 1}</span>
                {s}
              </button>
            ))}
          </div>
        ) : null}

        <div className="drawer-body single">
          {done ? (
            <section className="section success">
              <div className="big"><Ico e="✅" /></div>
              <h3>تم إنشاء «{done.name}»</h3>
              {done.warn ? <div className="alert">{done.warn}</div> : null}
              <p className="muted">
                معتمدة وظاهرة في التطبيق. تقدر تدخل التطبيق بالرقم <b dir="ltr">{toE164(phone)}</b> وكلمة السر <b dir="ltr">{password}</b>.{' '}
                <button type="button" className="btn btn-neutral" onClick={() => { void navigator.clipboard.writeText('الرقم: ' + toE164(phone) + '\n' + 'كلمة السر: ' + password); setCopied(true); }}>
                  {copied ? 'اتنسخت ✓' : 'نسخ بيانات الدخول'}
                </button>
              </p>
              <button className="btn btn-primary" onClick={onClose}>تمام</button>
            </section>
          ) : step === 0 ? (
            <section className="section">
              <label className="field">
                الاسم الثلاثي لصاحب المغسلة
                <input className="inp" value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </label>
              <label className="field">
                رقم الموبايل
                <input className="inp" dir="ltr" inputMode="tel" placeholder="01012345678" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </label>
              <label className="field">
                كلمة السر
                <div style={{ display: 'flex', gap: 8 }}>
                  <input className="inp" dir="ltr" placeholder="كلمة السر (8 حروف على الأقل)" value={password} onChange={(e) => setPassword(e.target.value)} />
                  <button type="button" className="btn btn-neutral" title="كلمة سر عشوائية" onClick={() => setPassword(genPassword())}><Ico e="🎲" /></button>
                </div>
              </label>
              <p className="note"><Ico e="📱" /> المغسلة هتدخل التطبيق بالرقم ده + كلمة السر دي.</p>
            </section>
          ) : step === 1 ? (
            <section className="section">
              <div className="img-row">
                <label className="img-box logo">
                  {logoUrl ? <img src={logoUrl} alt="" /> : <span><Ico e="🖼" /><small>اللوجو</small></span>}
                  <input type="file" accept="image/*" hidden onChange={onImg(setLogo)} />
                </label>
                <label className="img-box cover">
                  {coverUrl ? <img src={coverUrl} alt="" /> : <span><Ico e="🏞" /><small>صورة الغلاف</small></span>}
                  <input type="file" accept="image/*" hidden onChange={onImg(setCover)} />
                </label>
              </div>
              <p className="muted small">اختياري — لحد 3 ميجا لكل صورة. اضغط على المربع لاختيار صورة.</p>
              <label className="field">
                اسم المغسلة
                <input className="inp" value={bizName} onChange={(e) => setBizName(e.target.value)} />
              </label>
              <label className="field">
                العنوان
                <input className="inp" value={addr} onChange={(e) => setAddr(e.target.value)} />
              </label>
              <label className="field">
                الوصف
                <textarea className="inp" rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} />
              </label>
              <div className="flags">
                <label className="flag">
                  <div><b>موثّقة <Ico e="✔" /></b><div className="muted small">علامة توثيق جنب الاسم</div></div>
                  <input type="checkbox" className="switch" checked={verified} onChange={(e) => setVerified(e.target.checked)} />
                </label>
                <label className="flag">
                  <div><b>مميزة <Ico e="⭐" /></b><div className="muted small">تظهر في الرئيسية</div></div>
                  <input type="checkbox" className="switch" checked={featured} onChange={(e) => setFeatured(e.target.checked)} />
                </label>
              </div>
            </section>
          ) : (
            <section className="section">
              <LaundryOps v={ops} onChange={(patch) => { setErr(''); setOps((o) => ({ ...o, ...patch })); }} />
              {ops.lat == null ? <p className="note danger">من غير موقع المغسلة مش هتظهر «قريبة» للعملاء — حدده على الخريطة.</p> : null}
            </section>
          )}

          {err ? <div className="alert">{err}</div> : null}
        </div>

        {!done ? (
          <footer className="wizard-foot">
            {step > 0 ? (
              <button className="btn btn-neutral" disabled={busy} onClick={() => { setErr(''); setStep(step - 1); }}>رجوع</button>
            ) : (
              <button className="btn btn-neutral" onClick={onClose}>إلغاء</button>
            )}
            {!last ? (
              <button className="btn btn-primary" onClick={next}>التالي</button>
            ) : (
              <button className="btn btn-primary" disabled={busy} onClick={() => { setErr(''); create.mutate(); }}>
                {busy ? 'جاري الإنشاء…' : '✓ إنشاء المغسلة'}
              </button>
            )}
          </footer>
        ) : null}
      </aside>
    </div>
  );
}
