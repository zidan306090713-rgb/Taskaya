import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Ico } from '../components/Ico';
import { SkText } from '../components/Skeleton';
import { useUid } from '../lib/auth';
import { updateLaundry, uploadLaundryImage, type Laundry, type LaundryEdit, type PriceUnit } from '../lib/data';
import { money, toNum } from '../lib/format';
import { toEdit, useLaundry } from '../lib/queries';
import { useToast } from '../lib/toast';

export default function Profile() {
  const q = useLaundry();

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow">البيانات دي بتظهر للعملاء في التطبيق</p>
          <h1>بيانات المغسلة</h1>
        </div>
      </div>
      {q.isPending ? <ProfileSkeleton /> : null}
      {q.isError ? (
        <div className="card empty">
          <Ico e="⚠" size={28} />
          <b>معرفناش نجيب بيانات المغسلة</b>
          <button className="btn ghost" onClick={() => void q.refetch()}>حاول تاني</button>
        </div>
      ) : null}
      {q.isSuccess && !q.data ? (
        <div className="card empty">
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

// هيكل الصفحة لحد ما بيانات المغسلة توصل: نفس الأقسام بعناوينها الحقيقية + خانات + المعاينة
function SkField({ tall }: { tall?: boolean }) {
  return (
    <div className="field">
      <span><SkText w={100} /></span>
      <span className="sk" style={{ height: tall ? 88 : 46, borderRadius: 12 }} />
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div className="profile" aria-busy="true">
      <div className="profile-main">
        <div className="card open-card sk-static">
          <span className="oc-ic sk" />
          <div>
            <b><SkText w={170} /></b>
            <span className="muted small"><SkText w="70%" /></span>
          </div>
        </div>
        <Section e="🏪" title="البيانات الأساسية" sub="اسم ووصف واضحين بيخلّوا العميل يختارك">
          <SkField />
          <SkField tall />
          <div className="two"><SkField /><SkField /></div>
          <SkField tall />
        </Section>
        <Section e="🏷" title="الأسعار" sub="السعر ده بيظهر للعميل كبداية، والسعر النهائي بيتبعت في عرض السعر">
          <div className="two"><SkField /><SkField /></div>
        </Section>
      </div>
      <aside className="preview-wrap">
        <div className="eyebrow"><Ico e="📱" /> كده العميل شايفك في التطبيق</div>
        <div className="card preview">
          <div className="pv-cover sk" style={{ borderRadius: 0 }} />
          <div className="pv-body">
            <span className="pv-logo sk" style={{ display: 'block' }} />
            <b className="pv-name"><SkText w={140} /></b>
            <p className="pv-desc"><SkText w={200} /></p>
            <div className="hero-tags">
              <span className="sk" style={{ width: 54, height: 24, borderRadius: 999 }} />
              <span className="sk" style={{ width: 70, height: 24, borderRadius: 999 }} />
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}

function Section({ e, title, sub, children }: { e: string; title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="card form-sec">
      <div className="fs-head">
        <span className="fs-ic"><Ico e={e} /></span>
        <div>
          <h2>{title}</h2>
          {sub ? <p>{sub}</p> : null}
        </div>
      </div>
      <div className="fs-body">{children}</div>
    </section>
  );
}

function ProfileForm({ me }: { me: Laundry }) {
  const uid = useUid();
  const qc = useQueryClient();
  const toast = useToast();
  const start = toEdit(me);
  const startPrice = me.priceFrom != null ? String(me.priceFrom) : '';
  const [f, setF] = useState<LaundryEdit>(start);
  const [priceFrom, setPriceFrom] = useState(startPrice);
  const [uploading, setUploading] = useState<null | 'logo' | 'cover'>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = <K extends keyof LaundryEdit>(k: K, v: LaundryEdit[K]) => setF((x) => ({ ...x, [k]: v }));
  const dirty = JSON.stringify(f) !== JSON.stringify(start) || priceFrom !== startPrice;

  const save = async (e?: FormEvent) => {
    e?.preventDefault();
    setErr('');
    const pf = priceFrom.trim() ? toNum(priceFrom) : null;
    if (pf != null && !(pf >= 0)) return setErr('اكتب "السعر يبدأ من" رقم صحيح');
    setBusy(true);
    const er = await updateLaundry(uid, { ...f, priceFrom: pf });
    setBusy(false);
    if (er) return setErr(er);
    toast('التعديلات اتحفظت');
    void qc.invalidateQueries({ queryKey: ['laundry', uid] });
  };

  const reset = () => {
    setF(start);
    setPriceFrom(startPrice);
    setErr('');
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

  const pfNum = priceFrom.trim() ? toNum(priceFrom) : null;

  return (
    <form className="profile" onSubmit={save}>
      <div className="profile-main">
        <label className={`card open-card${f.isAvailable ? ' on' : ''}`}>
          <span className="oc-ic"><Ico e="⏻" size={20} /></span>
          <div>
            <b>{f.isAvailable ? 'المغسلة بتستقبل طلبات' : 'المغسلة مقفولة'}</b>
            <span className="muted small">لو قفلتها، المغسلة مش هتظهر للعملاء لحد ما تفتحها تاني</span>
          </div>
          <input type="checkbox" className="switch" checked={f.isAvailable} onChange={(e) => set('isAvailable', e.target.checked)} />
        </label>

        <Section e="🏪" title="البيانات الأساسية" sub="اسم ووصف واضحين بيخلّوا العميل يختارك">
          <label className="field">
            <span>اسم المغسلة</span>
            <input value={f.name} onChange={(e) => set('name', e.target.value)} maxLength={80} required />
          </label>
          <label className="field">
            <span>وصف المغسلة</span>
            <textarea rows={3} value={f.description ?? ''} onChange={(e) => set('description', e.target.value)} placeholder="مثلاً: غسيل سجاد وموكيت بالبخار، استلام وتوصيل مجاني" />
          </label>
          <div className="two">
            <label className="field">
              <span>عنوان المغسلة</span>
              <input value={f.address ?? ''} onChange={(e) => set('address', e.target.value)} placeholder="المنطقة، الشارع" />
            </label>
            <label className="field">
              <span>مواعيد العمل</span>
              <input value={f.hours ?? ''} onChange={(e) => set('hours', e.target.value)} placeholder="كل يوم من ١٠ الصبح لـ ١٠ بالليل" />
            </label>
          </div>
          <label className="field">
            <span>إزاي بنشتغل</span>
            <textarea rows={3} value={f.howItWorks ?? ''} onChange={(e) => set('howItWorks', e.target.value)} placeholder="مثلاً: بنستلم السجاد من البيت، بنقيسه ونبعتلك السعر النهائي، ونرجّعه خلال ٣ أيام" />
          </label>
        </Section>

        <Section e="🏷" title="الأسعار" sub="السعر ده بيظهر للعميل كبداية، والسعر النهائي بيتبعت في عرض السعر">
          <div className="two">
            <label className="field">
              <span>السعر يبدأ من (جنيه)</span>
              <input inputMode="decimal" dir="ltr" value={priceFrom} onChange={(e) => setPriceFrom(e.target.value)} placeholder="0" />
            </label>
            <div className="field">
              <span>طريقة الحساب</span>
              <div className="seg" role="radiogroup">
                {(['piece', 'sqm'] as PriceUnit[]).map((u) => (
                  <button type="button" key={u} role="radio" aria-checked={f.priceUnit === u} className={`seg-btn${f.priceUnit === u ? ' on' : ''}`} onClick={() => set('priceUnit', u)}>
                    {u === 'piece' ? 'بالقطعة' : 'بالمتر المربع'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Section>

        <Section e="🖼" title="الصور" sub="لوجو مربع وصورة غلاف عريضة (أقل من ٥ ميجا)">
          <div className="two">
            <ImageField label="اللوجو" value={f.logoUrl} busy={uploading === 'logo'} onChange={(v) => set('logoUrl', v)} onFile={(file) => void upload('logo', file)} />
            <ImageField label="صورة الغلاف" value={f.coverUrl} busy={uploading === 'cover'} onChange={(v) => set('coverUrl', v)} onFile={(file) => void upload('cover', file)} />
          </div>
        </Section>

        <Section e="📍" title="الموقع ونطاق الخدمة" sub="بيحددهم فريق تاسكاية — كلّمهم لو محتاج تغيير">
          <div className="ro-grid">
            <div><span className="muted small">الموقع</span><b>{me.latitude != null && me.longitude != null ? <bdi dir="ltr">{`${me.latitude.toFixed(5)}, ${me.longitude.toFixed(5)}`}</bdi> : '—'}</b></div>
            <div><span className="muted small">نطاق الخدمة</span><b>{me.serviceRadiusKm != null ? `${me.serviceRadiusKm.toLocaleString('ar-EG')} كم` : '—'}</b></div>
          </div>
          {me.latitude != null && me.longitude != null ? (
            <a className="contact-link" href={`https://www.google.com/maps?q=${me.latitude},${me.longitude}`} target="_blank" rel="noreferrer">
              <Ico e="🗺" /> شوف موقعك على الخريطة
            </a>
          ) : null}
        </Section>
      </div>

      {/* ===== معاينة: كده العميل شايفك ===== */}
      <aside className="preview-wrap">
        <div className="eyebrow"><Ico e="📱" /> كده العميل شايفك في التطبيق</div>
        <div className="card preview">
          <div className="pv-cover" style={f.coverUrl ? { backgroundImage: `url("${f.coverUrl}")` } : undefined} />
          <div className="pv-body">
            {f.logoUrl ? <img src={f.logoUrl} alt="" className="pv-logo" /> : <span className="pv-logo ph"><Ico e="🧺" size={26} /></span>}
            <b className="pv-name">{f.name || 'اسم المغسلة'}</b>
            <p className="pv-desc">{f.description || 'وصف المغسلة هيظهر هنا'}</p>
            <div className="hero-tags">
              <span className={`tag${f.isAvailable ? ' ok' : ''}`}>{f.isAvailable ? 'متاحة' : 'مقفولة'}</span>
              {me.isVerified ? <span className="tag accent"><Ico e="🛡" /> موثّقة</span> : null}
              <span className="tag"><Ico e="⭐" /> {me.ratingCount ? `${me.rating.toFixed(1)} (${me.ratingCount.toLocaleString('ar-EG')})` : 'جديدة'}</span>
            </div>
            <div className="pv-info">
              <div><Ico e="🏷" /><span>{pfNum != null && pfNum > 0 ? `من ${money(pfNum)} / ${f.priceUnit === 'sqm' ? 'م²' : 'القطعة'}` : 'السعر بعد المعاينة'}</span></div>
              {f.hours ? <div><Ico e="🕒" /><span>{f.hours}</span></div> : null}
              {f.address ? <div><Ico e="📍" /><span>{f.address}</span></div> : null}
            </div>
          </div>
        </div>
        <p className="muted small center">حالة الحساب: {STATUS_AR[me.status] ?? me.status}</p>
      </aside>

      {/* ===== شريط الحفظ: بيظهر لما يكون فيه تعديلات ===== */}
      {dirty || err ? (
        <div className="save-bar">
          {err ? <span className="sb-err"><Ico e="⚠" /> {err}</span> : <span><Ico e="✏" /> عندك تعديلات لسه ماتحفظتش</span>}
          <div className="btn-row">
            <button type="button" className="btn ghost" onClick={reset} disabled={busy}>تراجع</button>
            <button className="btn primary" disabled={busy}>
              <Ico e="💾" /> {busy ? 'جاري الحفظ…' : 'حفظ التعديلات'}
            </button>
          </div>
        </div>
      ) : null}
    </form>
  );
}

function ImageField({ label, value, busy, onChange, onFile }: { label: string; value: string | null; busy: boolean; onChange: (v: string) => void; onFile: (f: File | undefined) => void }) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="img-field">
        {value ? <img src={value} alt="" className="img-thumb" /> : <span className="img-thumb ph"><Ico e="🖼" /></span>}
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
