import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { Ico } from '../components/Ico';
import { OrbitLogo } from '../components/OrbitLogo';
import { useAuth } from '../lib/auth';
import { signIn } from '../lib/data';

const POINTS = [
  { e: '📥', t: 'كل طلبات العملاء القريبين منك في مكان واحد' },
  { e: '🧮', t: 'ابعت عرض السعر في ثواني بالحاسبة' },
  { e: '🗂', t: 'تابع كل سجادة من الاستلام لحد التسليم' },
];

// دخول بس — حسابات المغاسل بيعملها الأدمن (موبايل + كلمة سر). مفيش تسجيل جديد.
export default function Login() {
  const { session, denied, loading } = useAuth();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tried, setTried] = useState(false);

  if (!loading && session) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setTried(true);
    if (!phone.trim() || !password) return setError('اكتب رقم الموبايل وكلمة السر');
    setBusy(true);
    const err = await signIn(phone, password);
    setBusy(false);
    if (err) setError(err);
  };

  return (
    <div className="login-page">
      <section className="login-brand">
        <div className="lb-top">
          <span className="brand-mark"><OrbitLogo size={44} /></span>
          <div className="brand-name">TASKAYA</div>
        </div>
        <div className="lb-mid">
          <p className="lb-kicker">بوابة المغاسل</p>
          <h1>سجادك يرجعلك نضيف.<br />وشغلك يمشي أسرع.</h1>
          <ul>
            {POINTS.map((p) => (
              <li key={p.t}><span><Ico e={p.e} /></span>{p.t}</li>
            ))}
          </ul>
        </div>
        <p className="lb-foot">📍 العاشر من رمضان</p>
      </section>

      <section className="login-side">
        <form className="login-card" onSubmit={submit} noValidate>
          <div className="login-logo">
            <OrbitLogo size={72} />
          </div>
          <h2>أهلًا بيك تاني</h2>
          <p className="muted">ادخل برقم موبايل المغسلة وكلمة السر اللي اتبعتتلك</p>

          {error ? <div className="alert"><Ico e="⚠" />{error}</div> : null}
          {!error && denied && !busy ? (
            <div className="alert"><Ico e="⚠" />الحساب ده مش حساب مغسلة. البوابة دي للمغاسل بس.</div>
          ) : null}

          <label className="field">
            <span>رقم الموبايل</span>
            <input type="tel" dir="ltr" inputMode="tel" autoComplete="username" placeholder="01xxxxxxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus />
          </label>
          <label className="field">
            <span>كلمة السر</span>
            <div className="pw">
              <input type={show ? 'text' : 'password'} dir="ltr" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="link-btn" onClick={() => setShow((s) => !s)}>{show ? 'إخفاء' : 'إظهار'}</button>
            </div>
          </label>

          <button className="btn primary block lg" disabled={busy}>
            {busy ? <Ico e="⌛" className="spin" /> : null}
            {busy ? 'جاري الدخول…' : 'دخول'}
          </button>
          <p className="muted small center">{tried ? 'نسيت كلمة السر؟ كلّم فريق تاسكاية يعملك واحدة جديدة.' : 'مش معاك حساب؟ فريق تاسكاية هو اللي بيعمل حسابات المغاسل.'}</p>
        </form>
      </section>
    </div>
  );
}
