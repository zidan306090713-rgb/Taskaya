import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useUid } from './auth';
import { getLaundry, getLedger, getOrdersPage, type LaundryEdit, type Laundry, type Order, type OrderStats, type OrdersPage } from './data';

// نفس الـ queryKey في كل الصفحات → طلب واحد للسيرفر والكل بيشارك نفس البيانات.
// الصفحة الأولى = كل المفتوح + آخر 20 منتهي + أرقام الرئيسية. "تحميل المزيد" = 20 منتهي أقدم.
// الطلبات بس اللي بتتحدث لما ترجع للتاب (عشان الطلبات الجديدة تبان) — وده طلب صغير دلوقتي.
export function useOrders() {
  const uid = useUid();
  return useInfiniteQuery({
    queryKey: ['orders', uid],
    queryFn: ({ pageParam }) => getOrdersPage(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last: OrdersPage) => (last.hasMore ? last.nextBefore : undefined),
    select: (d): { list: Order[]; stats: OrderStats | null } => {
      const seen = new Set<string>();
      const list: Order[] = [];
      for (const p of d.pages) for (const o of p.orders) if (!seen.has(o.id)) { seen.add(o.id); list.push(o); }
      return { list, stats: d.pages[0]?.stats ?? null };
    },
    enabled: !!uid,
    refetchOnWindowFocus: true,
  });
}

export function useLaundry() {
  const uid = useUid();
  return useQuery({ queryKey: ['laundry', uid], queryFn: () => getLaundry(uid), enabled: !!uid, staleTime: 5 * 60_000, refetchOnWindowFocus: false });
}

export function useLedger() {
  const uid = useUid();
  return useQuery({ queryKey: ['ledger', uid], queryFn: () => getLedger(uid), enabled: !!uid, refetchOnWindowFocus: false });
}

// بيانات المغسلة بالشكل اللي updateLaundry محتاجه (عشان نغيّر حاجة واحدة زي "بتستقبل طلبات")
export const toEdit = (me: Laundry): LaundryEdit => ({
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
