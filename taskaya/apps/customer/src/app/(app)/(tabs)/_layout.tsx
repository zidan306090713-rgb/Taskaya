import { AppTabs } from '@/components/AppTabs';
import { LaundryAccountNotice } from '@/components/LaundryAccountNotice';
import { tr } from '@/i18n';
import { isProvider } from '@/lib/provider';
import { useAuth } from '@/providers/AuthProvider';

// تابات العميل — ولو اللي داخل حساب مغسلة بيشوف رسالة إن التطبيق للعملاء بس
export default function TabsLayout() {
  const { session } = useAuth();
  if (isProvider(session)) return <LaundryAccountNotice />;
  return (
    <AppTabs
      tabs={[
        { name: 'index', title: tr('الرئيسية', 'Home'), icon: 'home' },
        { name: 'orders', title: tr('طلباتي', 'My Orders'), icon: 'receipt' },
        { name: 'posts', title: tr('المنشورات', 'Posts'), icon: 'posts' },
        { name: 'coins', title: tr('العملات', 'Coins'), icon: 'coins' },
        { name: 'profile', title: tr('حسابي', 'Profile'), icon: 'person' },
      ]}
    />
  );
}
