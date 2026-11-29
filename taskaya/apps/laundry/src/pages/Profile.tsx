import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { toNum } from '../lib/format';
import { Ico } from '../components/Ico';
import { useUid } from '../lib/auth';
import { getLaundry, updateLaundry, uploadLaundryImage, type Laundry, type LaundryEdit, type PriceUnit } from '../lib/data';

export default function Profile() {
  const uid = useUid();
  const q = useQuery({ queryKey: ['laundry', uid], queryFn: () => getLaundry(uid), enabled: !!uid });

  return (
    <div className="page narrow">
      <div className="page-head">
        <div>
          <h1>بيانات المغسلة</h1>
          <p className="muted">البيانات دي بتظهر للعملاء في التطبيق</p>
        </div>
      </div>
      {q.isPending ? <div className="glass card-skel tall" /> : null}
      {q.isError ? (
        <div className="glass empty">
          <Ico e="⚠" size={28} />
          <b>معرفناش نجيب بيانات المغسلة</b>
          <button className="btn ghost" onClick={() => void q.refetch()}>حاول تاني</button>
        </div>
      ) : null}
      {q.isSuccess && !q.data ? (
        <div className="glass empty">
          <Ico e="🏪" size={28} />
          <b>ملف المغسلة لسه مش متعمل</b>
          <span className="muted small">كلّم فريق تاسكاية.</span>
        </div>
      ) : null}
      {/* key: لو البيانات اتغيرت من السيرفر، الفورم يبدأ من جديد بالقيم الجديدة */}
      {q.data ? <ProfileForm key={JSON.stringify(q.data)} me={q.data} /> : null}
    </div>
  );
}

const STATUS_AR: Record<string, string> = { approved: 'مفعّلة', pending: 'تحت المراجعة', rejected: 'مرفوضة', suspended: 'موقوفة' };

function ProfileForm({ me }: { me: Laundry }) {
  const uid = useUid();
  const qc = useQueryClient();
  const [f, setF] = useState<LaundryEdit>({
    name: me.name,
    description: me.description,
    address: me.address,
    logoUrl: me.logoUrl,
    coverUrl: me.coverUrl,
    isAvailable: me.isAvailable,
    hours: me.hours,
    howItWorks: me.howItWorks,
    priceUnit: me.priceUnit,
    priceFrom: me.priceFrom,
  });
  const [priceFrom, setPriceFrom] = useState(me.priceFrom != null ? String(me.priceFrom) : '');
  const [uploading, setUploading] = useState<null | 'logo' | 'cover'>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  const set = <K extends keyof LaundryEdit>(k: K, v: LaundryEdit[K]) => {
    setOk(false);
    setF((x) => ({ ...x, [k]: v }));
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    setOk(false);
    const pf = priceFrom.trim() ? toNum(priceFrom) : null;
    if (pf != null && !(pf >= 0)) return setErr('اكتب "السعر يبدأ من" رقم صحيح');
    setBusy(true);
    const er = await updateLaundry(uid, { ...f, priceFrom: pf });
    setBusy(false);
    if (er) return setErr(er);
    setOk(true);
    void qc.invalidateQueries({ queryKey: ['laundry', uid] });
  };

  // بيرفع الصورة ويحط رابطها في الخانة — الحفظ نفسه بزرار "حفظ التعديلات"
  const upload = async (kind: 'logo' | 'cover', file: File | undefined) => {
    if (!file) return;
    setErr('');
    setUploading(kind);
    const r = await uploadLaundryImage(uid, file, kind);
    setUploading(null);
    if (r.error) return setErr(r.error);
    if (r.url) set(kind === 'logo' ? 'logoUrl' : 'coverUrl', r.url);
  };

  return (
    <form className="profile" onSubmit={save}>
      <div className="glass profile-hero">
        <div className="cover" style={f.coverUrl ? { backgroundImage: `url("${f.coverUrl}")` } : undefined} />
        <div className="hero-row">
          {f.logoUrl ? <img src={f.logoUrl} alt="" className="hero-logo" /> : <span className="hero-logo ph"><Ico e="🧺" size={30} /></span>}
          <div className="hero-txt">
            <b>{f.name || 'اسم المغسلة'}</b>
            <div className="hero-tags">
              <span className="tag">{STATUS_AR[me.status] ?? me.status}</span>
              {me.isVerified ? <span className="tag accent"><Ico e="🛡" /> موثّقة</span> : null}
              <span className="tag">
                <Ico e="⭐" /> {me.ratingCount ? `${me.rating.toFixed(1)} (${me.ratingCount.toLocaleString('ar-EG')})` : 'لسه مفيش تقييمات'}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="glass form-card">
        <label className="switch-row">
          <div>
            <b>بتستقبل طلبات جديدة</b>
            <span className="muted small">لو قفلتها، المغسلة مش هتظهر للعملاء لحد ما تفتحها تاني</span>
          </div>
          <input type="checkbox" className="switch" checked={f.isAvailable} onChange={(e) => set('isAvailable', e.target.checked)} />
        </label>

        <label className="field">
          <span>اسم المغسلة</span>
          <input value={f.name} onChange={(e) => set('name', e.target.value)} maxLength={80} required />
        </label>
        <label className="field">
          <span>وصف المغسلة</span>
          <textarea rows={4} value={f.description ?? ''} onChange={(e) => set('description', e.target.value)} placeholder="مثلاً: غسيل سجاد وموكيت بالبخار، استلام وتوصيل مجاني" />
        </label>
        <label className="field">
          <span>عنوان المغسلة</span>
          <input value={f.address ?? ''} onChange={(e) => set('address', e.target.value)} placeholder="المنطقة، الشارع" />
        </label>
        <label className="field">
          <span>مواعيد العمل</span>
          <input value={f.hours ?? ''} onChange={(e) => set('hours', e.target.value)} placeholder="مثلاً: كل يوم من ١٠ الصبح لـ ١٠ بالليل، والجمعة إجازة" />
        </label>
        <label className="field">
          <span>إزاي بنشتغل</span>
          <textarea rows={4} value={f.howItWorks ?? ''} onChange={(e) => set('howItWorks', e.target.value)} placeholder="مثلاً: بنستلم السجاد من البيت، بنقيسه ونبعتلك السعر النهائي، ونرجّعه خلال ٣ أيام" />
        </label>
        <div className="two">
          <label className="field">
            <span>السعر يبدأ من (جنيه)</span>
            <input inputMode="decimal" dir="ltr" value={priceFrom} onChange={(e) => { setOk(false); setPriceFrom(e.target.value); }} placeholder="0" />
          </label>
          <div className="field">
            <span>طريقة الحساب</span>
            <div className="seg" role="radiogroup">
              {(['piece', 'sqm'] as PriceUnit[]).map((u) => (
                <button type="button" key={u} role="radio" aria-checked={f.priceUnit === u} className={`seg-btn${f.priceUnit === u ? ' on' : ''}`} onClick={() => set('priceUnit', u)}>
                  {u === 'piece' ? 'بالقطعة' : 'بالمتر'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="two">
          <ImageField label="اللوجو" value={f.logoUrl} busy={uploading === 'logo'} onChange={(v) => set('logoUrl', v)} onFile={(file) => void upload('logo', file)} />
          <ImageField label="صورة الغلاف" value={f.coverUrl} busy={uploading === 'cover'} onChange={(v) => set('coverUrl', v)} onFile={(file) => void upload('cover', file)} />
        </div>

        <div className="readonly">
          <div className="rb-label"><Ico e="📍" /> الموقع ونطاق الخدمة</div>
          <div className="ro-grid">
            <div><span className="muted small">الموقع</span><b>{me.latitude != null && me.longitude != null ? <bdi dir="ltr">{`${me.latitude.toFixed(5)}, ${me.longitude.toFixed(5)}`}</bdi> : '—'}</b></div>
            <div><span className="muted small">نطاق الخدمة</span><b>{me.serviceRadiusKm != null ? `${me.serviceRadiusKm.toLocaleString('ar-EG')} كم` : '—'}</b></div>
          </div>
          <span className="muted small"><Ico e="ℹ" /> الموقع ونطاق الخدمة بيحددهم الأدمن — لو محتاج تغيّرهم كلّم فريق تاسكاية.</span>
        </div>

        {err ? <div className="alert"><Ico e="⚠" />{err}</div> : null}
        {ok ? <div className="ok-msg"><Ico e="✅" />اتحفظ</div> : null}

        <button className="btn primary" disabled={busy}>
          <Ico e="💾" /> {busy ? 'جاري الحفظ…' : 'حفظ التعديلات'}
        </button>
      </div>
    </form>
  );
}

function ImageField({ label, value, busy, onChange, onFile }: { label: string; value: string | null; busy: boolean; onChange: (v: string) => void; onFile: (f: File | undefined) => void }) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="img-field">
        <input dir="ltr" type="url" value={value ?? ''} onChange={(e) => onChange(e.target.value)} placeholder="https://…" />
        <label className={`btn ghost upload${busy ? ' busy' : ''}`} title={`رفع ${label}`}>
          <Ico e={busy ? '⌛' : '📤'} className={busy ? 'spin' : ''} />
          رفع
          <input
            type="file"
            accept="image/*"
            hidden
            disabled={busy}
            onChange={(e) => {
              onFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
      </div>
    </div>
  );
}
