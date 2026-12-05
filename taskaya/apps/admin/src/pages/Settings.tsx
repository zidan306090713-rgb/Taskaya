import { lazy, Suspense } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { Ico } from '../components/Ico';
import { Skeleton } from '../components/Skeleton';
import { useAuth, type Section } from '../lib/auth';

const Catalog = lazy(() => import('./Catalog'));
const Team = lazy(() => import('./Team'));
const PaymentSettings = lazy(() => import('../components/PaymentSettings'));

type Tab = 'catalog' | 'team' | 'payment';
const TABS: { k: Tab; label: string; icon: string; section: Section }[] = [
  { k: 'catalog', label: 'الأقسام والخدمات', icon: '🧰', section: 'catalog' },
  { k: 'team', label: 'الفريق', icon: '👥', section: 'team' },
  { k: 'payment', label: 'بيانات التحويل', icon: '💵', section: 'money' },
];

// الإعدادات = الأقسام والخدمات + الفريق في صفحة واحدة (كل تاب بيظهر حسب صلاحية العضو)
export default function Settings() {
  const { can, firstPath } = useAuth();
  const [params, setParams] = useSearchParams();
  const allowed = TABS.filter((t) => can(t.section));
  if (allowed.length === 0) return <Navigate to={firstPath() ?? '/'} replace />;
  const tab = allowed.find((t) => t.k === params.get('tab')) ?? allowed[0];

  return (
    <div className="settings">
      <h1 className="page-title">الإعدادات</h1>
      {allowed.length > 1 ? (
        <div className="seg settings-seg">
          {allowed.map((t) => (
            <button key={t.k} className={t.k === tab.k ? 'on' : ''} onClick={() => setParams({ tab: t.k }, { replace: true })}>
              <Ico e={t.icon} /> {t.label}
            </button>
          ))}
        </div>
      ) : null}
      <div className="settings-body">
        <Suspense fallback={<Skeleton kind="page" />}>{tab.k === 'catalog' ? <Catalog /> : tab.k === 'team' ? <Team /> : <PaymentSettings />}</Suspense>
      </div>
    </div>
  );
}
