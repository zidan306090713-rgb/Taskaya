import { useQuery } from '@tanstack/react-query';
import { useUid } from './auth';
import { getLaundry, getLedger, getOrders, type LaundryEdit, type Laundry } from './data';

// نفس الـ queryKey في كل الصفحات → طلب واحد للسيرفر والكل بيشارك نفس البيانات
export function useOrders() {
  const uid = useUid();
  return useQuery({ queryKey: ['orders', uid], queryFn: getOrders, enabled: !!uid });
}

export function useLaundry() {
  const uid = useUid();
  return useQuery({ queryKey: ['laundry', uid], queryFn: () => getLaundry(uid), enabled: !!uid });
}

export function useLedger() {
  const uid = useUid();
  return useQuery({ queryKey: ['ledger', uid], queryFn: () => getLedger(uid), enabled: !!uid });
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
