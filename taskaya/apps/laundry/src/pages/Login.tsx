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

// نقط زرقا صغيرة طايرة في الخلفية (زي شاشة دخول التطبيق)
const DOTS = [
  { top: '58%', left: '6%', s: 6 }, { top: '64%', right: '5%', s: 9 }, { top: '79%', right: '27%', s: 4 },
  { top: '85%', left: '9%', s: 6 }, { top: '87%', left: '40%', s: 6 }, { top: '95%', left: '47%', s: 8 },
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
        {/* موبايل: نفس AuthHero + GlowBg بتوع التطبيق بالظبط، والكارت راكب على الهيدر */}
        <span className="lg-blob b1" aria-hidden="true" />
        <span className="lg-blob b2" aria-hidden="true" />
        <span className="lg-blob b3" aria-hidden="true" />
        <header className="login-hero" aria-hidden="true">
          <span className="lh-glow g1" />
          <span className="lh-glow g2" />
          <span className="lh-sheen" />
          <span className="lh-ring"><span className="lh-logo"><OrbitLogo size={70} /></span></span>
          <div className="lh-name">TASKAYA</div>
          <p className="lh-tag">سجادك يرجعلك نضيف. من غير ما تتحرك.</p>
        </header>
        {DOTS.map((d, i) => (
          <span key={i} className="login-dot" style={{ top: d.top, left: d.left, right: d.right, width: d.s, height: d.s }} />
        ))}

        <div className="login-stack">
          <form className="login-card" onSubmit={submit} noValidate>
            <div className="lc-head">
              <h2>أهلًا بعودتك</h2>
              <p className="muted">ادخل برقم موبايل المغسلة وكلمة السر اللي اتبعتتلك</p>
            </div>

            <label className="lfield">
              <Ico e="📞" className="lf-ico" />
              <input type="tel" inputMode="tel" autoComplete="username" placeholder="رقم الموبايل" aria-label="رقم الموبايل" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </label>
            <label className="lfield">
              <Ico e="🔒" className="lf-ico" />
              <input type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="كلمة السر" aria-label="كلمة السر" value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="lf-eye" onClick={() => setShow((s) => !s)} aria-label={show ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'}>
                <Ico e={show ? '🙈' : '👁'} />
              </button>
            </label>

            {error ? <div className="alert"><Ico e="⚠" />{error}</div> : null}
            {!error && denied && !busy ? (
              <div className="alert"><Ico e="⚠" />الحساب ده مش حساب مغسلة. البوابة دي للمغاسل بس.</div>
            ) : null}

            {/* زي التطبيق: الكلام وبعده سهم لليمين (الصف LTR) */}
            <button className="login-cta" disabled={busy}>
              {busy ? <Ico e="⌛" className="spin" /> : <span className="cta-row"><span>تسجيل الدخول</span><Ico e="→" /></span>}
            </button>
          </form>

          <p className="login-note">
            {tried ? 'نسيت كلمة السر؟ ' : 'مش معاك حساب؟ '}
            <b>{tried ? 'كلّم فريق تاسكاية' : 'فريق تاسكاية بيعمله ليك'}</b>
          </p>
          <p className="login-secure"><Ico e="🛡" />اتصال آمن ومشفّر</p>
        </div>
      </section>
    </div>
  );
}
