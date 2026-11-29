import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { Ico } from '../components/Ico';
import { OrbitLogo } from '../components/OrbitLogo';
import { useAuth } from '../lib/auth';
import { signIn } from '../lib/data';

// دخول بس — حسابات المغاسل بيعملها الأدمن (موبايل + كلمة سر). مفيش تسجيل جديد.
export default function Login() {
  const { session, denied, loading } = useAuth();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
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
      <form className="glass login-card" onSubmit={submit} noValidate>
        <div className="login-logo">
          <OrbitLogo size={92} />
          <div className="brand-name big">TASKAYA</div>
        </div>
        <h1>بوابة المغاسل</h1>
        <p className="muted">ادخل برقم موبايل المغسلة وكلمة السر اللي اتبعتتلك</p>

        {error ? <div className="alert"><Ico e="⚠" />{error}</div> : null}
        {!error && denied && !busy ? (
          <div className="alert"><Ico e="⚠" />الحساب ده مش حساب مغسلة. البوابة دي للمغاسل بس.</div>
        ) : null}

        <label className="field">
          <span>رقم الموبايل</span>
          <input type="tel" dir="ltr" inputMode="tel" autoComplete="username" placeholder="01xxxxxxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label className="field">
          <span>كلمة السر</span>
          <input type="password" dir="ltr" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>

        <button className="btn primary block" disabled={busy}>
          {busy ? 'جاري الدخول…' : 'دخول'}
        </button>
        <p className="muted small center">{tried ? 'نسيت كلمة السر؟ كلّم فريق تاسكاية يعملك واحدة جديدة.' : 'مش معاك حساب؟ فريق تاسكاية هو اللي بيعمل حسابات المغاسل.'}</p>
      </form>
    </div>
  );
}
