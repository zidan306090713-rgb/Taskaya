import { supabase } from './supabase';

// طلبات سداد المغاسل (migration 042)
export type PayMethod = 'vodafone_cash' | 'instapay';
export const METHOD_AR: Record<PayMethod, string> = { vodafone_cash: 'فودافون كاش', instapay: 'انستاباي' };

export type PayRequest = {
  id: string;
  provider_id: string;
  amount: number;
  method: PayMethod;
  proof_path: string;
  note: string | null;
  created_at: string;
  business_name: string;
  logo_url: string | null;
  balance: number; // مديونية المغسلة دلوقتي (موجب = عليها)
};

export type PaySettings = { vodafone_cash: string | null; instapay: string | null; account_name: string | null; note: string | null };

export async function countPayRequests(): Promise<number> {
  const { count, error } = await supabase.from('payment_submissions').select('id', { count: 'exact', head: true }).eq('status', 'pending');
  if (error) throw error;
  return count ?? 0;
}

export async function fetchPayRequests(): Promise<PayRequest[]> {
  const { data, error } = await supabase.rpc('admin_payment_requests');
  if (error) throw error;
  return ((data ?? []) as PayRequest[]).map((r) => ({ ...r, amount: Number(r.amount), balance: Number(r.balance) }));
}

export async function proofUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from('payments').createSignedUrl(path, 60 * 30);
  return data?.signedUrl ?? null;
}

export async function reviewPayment(id: string, approve: boolean, amount: number | null, reason: string | null) {
  const { error } = await supabase.rpc('admin_review_payment', { p_id: id, p_approve: approve, p_amount: amount, p_reason: reason });
  if (error) {
    const m = error.message;
    if (m.includes('FORBIDDEN')) throw new Error('مالكش صلاحية على الفلوس');
    if (m.includes('BAD_AMOUNT')) throw new Error('اكتب مبلغ صحيح أكبر من صفر');
    if (m.includes('REASON_REQUIRED')) throw new Error('اكتب سبب الرفض');
    if (m.includes('ALREADY_REVIEWED')) throw new Error('الطلب ده اتراجع قبل كده');
    throw new Error(m);
  }
}

export async function fetchPaySettings(): Promise<PaySettings> {
  const { data, error } = await supabase.from('payment_settings').select('vodafone_cash, instapay, account_name, note').eq('id', 1).maybeSingle();
  if (error) throw error;
  return (data as PaySettings | null) ?? { vodafone_cash: null, instapay: null, account_name: null, note: null };
}

export async function savePaySettings(s: PaySettings) {
  const clean = (v: string | null) => (v ?? '').trim() || null;
  const { data, error } = await supabase
    .from('payment_settings')
    .update({ vodafone_cash: clean(s.vodafone_cash), instapay: clean(s.instapay), account_name: clean(s.account_name), note: clean(s.note), updated_at: new Date().toISOString() })
    .eq('id', 1)
    .select('id')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('مالكش صلاحية تعدّل بيانات التحويل');
}

export type PayHistoryRow = {
  id: string;
  amount: number;
  approved_amount: number | null;
  method: PayMethod;
  status: 'pending' | 'approved' | 'rejected';
  reject_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
  provider: { business_name: string } | null;
};

export async function fetchPayHistory(): Promise<PayHistoryRow[]> {
  const { data, error } = await supabase
    .from('payment_submissions')
    .select('id, amount, approved_amount, method, status, reject_reason, created_at, reviewed_at, provider:provider_profiles(business_name)')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return ((data ?? []) as unknown as PayHistoryRow[]).map((r) => ({
    ...r,
    amount: Number(r.amount),
    approved_amount: r.approved_amount == null ? null : Number(r.approved_amount),
  }));
}
