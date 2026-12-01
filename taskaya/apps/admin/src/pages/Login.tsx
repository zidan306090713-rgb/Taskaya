import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, LoaderCircle, Lock, Mail, ShieldCheck, TriangleAlert } from 'lucide-react';
import { OrbitLogo } from '../components/OrbitLogo';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';

// نقط زرقا صغيرة في الخلفية (زي شاشة دخول التطبيق)
const DOTS = [
  { top: '58%', left: '6%', s: 6 }, { top: '64%', right: '5%', s: 9 }, { top: '79%', right: '27%', s: 4 },
  { top: '85%', left: '9%', s: 6 }, { top: '87%', left: '40%', s: 6 }, { top: '95%', left: '47%', s: 8 },
];

// نفس شاشة دخول التطبيق: هيدر أزرق متدرّج (AuthHero) + كارت زجاج راكب عليه (AuthCard)
export default function Login() {
  const { admin, denied, loading } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!loading && admin) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) return setError('اكتب الإيميل وكلمة السر');
    setBusy(true);
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (err) setError(err.message === 'Invalid login credentials' ? 'الإيميل أو كلمة السر غلط' : err.message);
  };

  return (
    <div className="al-page">
      <span className="al-blob b1" aria-hidden="true" />
      <span className="al-blob b2" aria-hidden="true" />
      <span className="al-blob b3" aria-hidden="true" />
      <header className="al-hero" aria-hidden="true">
        <span className="al-glow g1" />
        <span className="al-glow g2" />
        <span className="al-sheen" />
        <span className="al-ring"><span className="al-logo"><OrbitLogo size={70} /></span></span>
        <div className="al-name">TASKAYA</div>
        <p className="al-tag">لوحة التحكم</p>
      </header>
      {DOTS.map((d, i) => (
        <span key={i} className="al-dot" style={{ top: d.top, left: d.left, right: d.right, width: d.s, height: d.s }} />
      ))}

      <div className="al-stack">
        <form className="al-card" onSubmit={submit} noValidate>
          <div className="al-head">
            <h2>أهلًا بعودتك</h2>
            <p>سجّل دخول بحساب الأدمن</p>
          </div>

          <label className="al-field">
            <Mail size={20} strokeWidth={1.75} />
            <input type="email" autoComplete="email" placeholder="الإيميل" aria-label="الإيميل" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="al-field">
            <Lock size={20} strokeWidth={1.75} />
            <input type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="كلمة السر" aria-label="كلمة السر" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="al-eye" onClick={() => setShow((s) => !s)} aria-label={show ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'}>
              {show ? <EyeOff size={21} strokeWidth={1.75} /> : <Eye size={21} strokeWidth={1.75} />}
            </button>
          </label>

          {error ? <div className="alert al-alert"><TriangleAlert size={16} />{error}</div> : null}
          {!error && denied && !busy ? <div className="alert al-alert"><TriangleAlert size={16} />الحساب ده مش عنده صلاحية أدمن</div> : null}

          <button className="al-cta" disabled={busy}>
            {busy ? <LoaderCircle size={20} className="al-spin" /> : <span className="al-cta-row"><span>تسجيل الدخول</span><ArrowRight size={19} /></span>}
          </button>
        </form>

        <p className="al-secure"><ShieldCheck size={14} strokeWidth={1.75} />اتصال آمن ومشفّر</p>
      </div>
    </div>
  );
}
