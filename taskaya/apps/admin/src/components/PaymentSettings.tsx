import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FieldsSkeleton } from './Skeleton';
import { useEffect, useState, type ChangeEvent } from 'react';
import { useAuth } from '../lib/auth';
import { fetchPaySettings, savePaySettings, type PaySettings as S } from '../lib/payments';
import { Ico } from './Ico';

// الإعدادات ← بيانات التحويل: الرقم والعنوان اللي المغاسل بتحوّل عليهم
export default function PaymentSettings() {
  const qc = useQueryClient();
  const canEdit = useAuth().can('money', true);
  const q = useQuery({ queryKey: ['pay-settings'], queryFn: fetchPaySettings });
  const [f, setF] = useState<S>({ vodafone_cash: '', instapay: '', account_name: '', note: '' });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (q.data) setF({ vodafone_cash: q.data.vodafone_cash ?? '', instapay: q.data.instapay ?? '', account_name: q.data.account_name ?? '', note: q.data.note ?? '' });
  }, [q.data]);

  const save = useMutation({
    mutationFn: () => savePaySettings(f),
    onSuccess: () => {
      setErr('');
      setMsg('اتحفظ');
      void qc.invalidateQueries({ queryKey: ['pay-settings'] });
    },
    onError: (e) => {
      setMsg('');
      setErr((e as Error).message);
    },
  });
  const set = (k: keyof S) => (e: ChangeEvent<HTMLInputElement>) => {
    setMsg('');
    setF({ ...f, [k]: e.target.value });
  };

  return (
    <section className="panel pay-settings">
      <div className="panel-head">
        <h3><Ico e="💵" /> بيانات التحويل</h3>
        <span className="muted small">بتظهر للمغاسل في صفحة "سداد المديونية"</span>
      </div>
      {q.isLoading ? <FieldsSkeleton n={4} /> : null}
      <fieldset className="page-fs" disabled={!canEdit} hidden={q.isLoading}>
        <label className="field">
          <span><Ico e="📱" /> رقم فودافون كاش</span>
          <input dir="ltr" inputMode="tel" value={f.vodafone_cash ?? ''} onChange={set('vodafone_cash')} placeholder="010xxxxxxxx" />
        </label>
        <label className="field">
          <span><Ico e="⚡" /> عنوان انستاباي (أو رقمه)</span>
          <input dir="ltr" value={f.instapay ?? ''} onChange={set('instapay')} placeholder="name@instapay" />
        </label>
        <label className="field">
          <span><Ico e="👤" /> اسم صاحب الحساب</span>
          <input value={f.account_name ?? ''} onChange={set('account_name')} placeholder="الاسم اللي هيظهر للمغسلة وقت التحويل" />
        </label>
        <label className="field">
          <span><Ico e="📝" /> ملاحظة للمغاسل (اختياري)</span>
          <input value={f.note ?? ''} onChange={set('note')} placeholder="مثلاً: التسوية كل يوم سبت" />
        </label>
        {err ? <div className="alert">{err}</div> : null}
        <div className="actions">
          <button className="btn btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? 'جاري الحفظ…' : msg || 'حفظ'}
          </button>
        </div>
      </fieldset>
      {!canEdit ? <p className="muted small">عندك صلاحية عرض بس.</p> : null}
    </section>
  );
}
