import type { Status } from './bookings';
import { supabase } from './supabase';

// شكل رد admin_home (migration 049: رئيسية المغاسل)
export type DayPoint = { day: string; created: number; completed: number; revenue: number };

export type QuoteWait = {
  id: string;
  booking_number: number;
  status: Status;
  since: string;
  laundry_id: string | null;
  laundry: string | null;
  customer: string | null;
  details: string | null;
};

export type NeedKind = 'quote_wait' | 'stuck' | 'bad_review' | 'debt' | 'no_location';
export type Need = {
  kind: NeedKind;
  id: string; // طلب (quote_wait/stuck/bad_review) أو مغسلة (debt/no_location)
  booking_number: number | null;
  status: string | null; // حالة الطلب، أو عدد النجوم في bad_review
  laundry: string | null;
  sub: string | null; // العميل، أو تعليق التقييم
  since: string | null;
  amount: number | null; // المديونية في debt
};

export type TopLaundry = {
  id: string;
  name: string;
  logo_url: string | null;
  rating_avg: number;
  rating_count: number;
  orders: number;
  delivered: number;
  cancelled: number;
  revenue: number | null;
  reply_min: number | null;
};

export type Dash = {
  days: number;
  can_money: boolean;
  debt_min: number;
  counts: {
    awaiting_quote: number;
    quote_sent: number;
    at_laundry: number;
    on_way: number;
    created: number;
    created_prev: number;
    completed: number;
    completed_prev: number;
  };
  money: {
    revenue: number;
    revenue_prev: number;
    commission: number;
    commission_prev: number;
    today_revenue: number;
    today_commission: number;
    debt: number;
  } | null;
  series: DayPoint[];
  quotes_total: number;
  quotes_late: number;
  quotes: QuoteWait[];
  needs_total: number;
  needs: Need[];
  top_laundries: TopLaundry[];
};

// طلب واحد بيجيب كل أرقام الرئيسية (بتتحسب جوه قاعدة البيانات)
export async function fetchDashboard(days: number): Promise<Dash> {
  const { data, error } = await supabase.rpc('admin_home', { p_days: days });
  if (error) throw error;
  return data as Dash;
}

// الطلب اتأخر في عرض السعر بعد كام ساعة
export const LATE_QUOTE_HOURS = 3;
