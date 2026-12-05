import { supabase } from './supabase';

export type AdminReview = {
  id: string;
  rating: number;
  comment: string | null;
  first_name: string | null;
  created_at: string;
  is_hidden: boolean;
};

// آخر تقييمات المغسلة (حتى المخفية) — 048_admin_reviews
export async function fetchProviderReviews(providerId: string, limit = 20): Promise<AdminReview[]> {
  const { data, error } = await supabase.rpc('admin_provider_reviews', { p_provider: providerId, p_limit: limit });
  if (error) throw error;
  return (data ?? []) as AdminReview[];
}

// إخفاء/إظهار تقييم — السيرفر بيعيد حساب متوسط تقييم المغسلة
export async function setReviewHidden(reviewId: string, hidden: boolean) {
  const { error } = await supabase.rpc('admin_set_review_hidden', { p_review: reviewId, p_hidden: hidden });
  if (error) throw error;
}
