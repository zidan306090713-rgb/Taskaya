import { useQueryClient } from '@tanstack/react-query';
import { useState, Suspense } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useUid } from '../lib/auth';
import { signOut, updateLaundry } from '../lib/data';
import { isFreshPost, toEdit, useLaundry, useOrders, usePosts } from '../lib/queries';
import { statusOf } from '../lib/status';
import { useTheme } from '../lib/theme';
import { useToast } from '../lib/toast';
import { Ico } from './Ico';
import { OrbitLogo } from './OrbitLogo';
import { PushBridge } from './PushBridge';
import { disablePush } from '../lib/webpush';

const NAV = [
  { to: '/', e: '🏠', label: 'الرئيسية', short: 'الرئيسية' },
  { to: '/orders', e: '📋', label: 'الطلبات', short: 'الطلبات', badge: 'orders' },
  { to: '/posts', e: '💬', label: 'المنشورات', short: 'المنشورات', badge: 'posts' },
  { to: '/wallet', e: '💰', label: 'المحفظة', short: 'المحفظة' },
  { to: '/profile', e: '🏪', label: 'بيانات المغسلة', short: 'المغسلة' },
];

export default function Layout() {
  const uid = useUid();
  const qc = useQueryClient();
  const toast = useToast();
  const { mode, toggle } = useTheme();
  const { data: me } = useLaundry();
  const { data: orders } = useOrders();
  const [switching, setSwitching] = useState(false);
  const { data: posts } = usePosts();
  const freshOrders = (orders?.list ?? []).filter((o) => statusOf(o.status).tab === 'new').length;
  // الرقم جنب "المنشورات" = منشورات مفتوحة لسه مبعتّش عليها عرض
  const freshPosts = (posts ?? []).filter(isFreshPost).length;
  const badgeOf = (b?: string) => (b === 'orders' ? freshOrders : b === 'posts' ? freshPosts : 0);

  const logout = async () => {
    await disablePush().catch(() => {});
    await signOut();
    qc.clear();
  };

  // فتح/قفل استقبال الطلبات من أي صفحة
  const toggleOpen = async () => {
    if (!me || switching) return;
    setSwitching(true);
    const err = await updateLaundry(uid, { ...toEdit(me), isAvailable: !me.isAvailable });
    await qc.invalidateQueries({ queryKey: ['laundry', uid] });
    setSwitching(false);
    if (err) toast(err, 'error');
    else toast(me.isAvailable ? 'قفلنا استقبال الطلبات' : 'المغسلة بقت بتستقبل طلبات');
  };

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <span className="brand-mark"><OrbitLogo size={40} /></span>
          <div>
            <div className="brand-name">TASKAYA</div>
            <div className="brand-sub">بوابة المغاسل</div>
          </div>
        </div>

        <nav className="nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end className={({ isActive }) => `nav-item${isActive ? ' on' : ''}`}>
              <Ico e={n.e} />
              <span>{n.label}</span>
              {badgeOf(n.badge) ? <span className="nav-badge">{badgeOf(n.badge).toLocaleString('ar-EG')}</span> : null}
            </NavLink>
          ))}
        </nav>

        <div className="side-foot">
          {me ? (
            <button className={`avail${me.isAvailable ? ' on' : ''}`} onClick={() => void toggleOpen()} disabled={switching}>
              <span className="avail-dot" />
              <span className="avail-txt">
                <b>{me.isAvailable ? 'بتستقبل طلبات' : 'مقفولة دلوقتي'}</b>
                <small>{me.isAvailable ? 'دوس عشان تقفل مؤقتًا' : 'العملاء مش شايفينك — دوس للفتح'}</small>
              </span>
              <span className={`mini-switch${me.isAvailable ? ' on' : ''}`} />
            </button>
          ) : null}

          <div className="me">
            {me?.logoUrl ? <img src={me.logoUrl} alt="" className="me-logo" /> : <span className="me-logo ph"><Ico e="🧺" /></span>}
            <div className="me-txt">
              <b>{me?.name ?? '…'}</b>
              <span>{me?.ratingCount ? `★ ${me.rating.toFixed(1)} · ${me.ratingCount.toLocaleString('ar-EG')} تقييم` : 'لسه مفيش تقييمات'}</span>
            </div>
            <button className="side-icon" onClick={toggle} title={mode === 'dark' ? 'الوضع الفاتح' : 'الوضع الليلي'}>
              <Ico e={mode === 'dark' ? '☀' : '🌙'} />
            </button>
            <button className="side-icon" onClick={() => void logout()} title="خروج">
              <Ico e="🚪" />
            </button>
          </div>
        </div>
      </aside>

      {/* الموبايل: شريط فوق + تنقّل تحت */}
      <header className="topbar">
        <div className="brand">
          <OrbitLogo size={30} />
          <div className="brand-name">TASKAYA</div>
        </div>
        <div className="top-btns">
          {me ? (
            <button className={`avail-pill${me.isAvailable ? ' on' : ''}`} onClick={() => void toggleOpen()} disabled={switching}>
              <span className="avail-dot" />
              {me.isAvailable ? 'مفتوحة' : 'مقفولة'}
            </button>
          ) : null}
          <button className="icon-btn" onClick={toggle} aria-label="تغيير الوضع">
            <Ico e={mode === 'dark' ? '☀' : '🌙'} />
          </button>
          <button className="icon-btn" onClick={() => void logout()} aria-label="خروج">
            <Ico e="🚪" />
          </button>
        </div>
      </header>

      <main className="main">
        <PushBridge />
        {/* الصفحة بتتحمّل لوحدها (lazy) — الهيكل والقايمة بيفضلوا ظاهرين */}
        <Suspense fallback={<div className="page"><div className="card card-skel" /></div>}>
          <Outlet />
        </Suspense>
      </main>

      <nav className="bottom-nav">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end className={({ isActive }) => `bn-item${isActive ? ' on' : ''}`}>
            <span className="bn-ic">
              <Ico e={n.e} size={20} />
              {badgeOf(n.badge) ? <i>{badgeOf(n.badge).toLocaleString('ar-EG')}</i> : null}
            </span>
            <span>{n.short}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
