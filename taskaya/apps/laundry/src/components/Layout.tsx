import { useQuery, useQueryClient } from '@tanstack/react-query';
import { NavLink, Outlet } from 'react-router-dom';
import { useUid } from '../lib/auth';
import { getLaundry, signOut } from '../lib/data';
import { useTheme } from '../lib/theme';
import { Ico } from './Ico';
import { OrbitLogo } from './OrbitLogo';

const NAV = [
  { to: '/', e: '📋', label: 'الطلبات' },
  { to: '/wallet', e: '💰', label: 'المحفظة' },
  { to: '/profile', e: '🏪', label: 'بيانات المغسلة' },
];

export default function Layout() {
  const uid = useUid();
  const qc = useQueryClient();
  const { mode, toggle } = useTheme();
  const { data: me } = useQuery({ queryKey: ['laundry', uid], queryFn: () => getLaundry(uid), enabled: !!uid });

  const logout = async () => {
    await signOut();
    qc.clear();
  };

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <OrbitLogo size={46} />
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
            </NavLink>
          ))}
        </nav>

        <div className="side-foot">
          {me ? (
            <div className="me">
              {me.logoUrl ? <img src={me.logoUrl} alt="" className="me-logo" /> : <span className="me-logo ph"><Ico e="🧺" /></span>}
              <div className="me-txt">
                <b>{me.name}</b>
                <span className={me.isAvailable ? 'dot-on' : 'dot-off'}>{me.isAvailable ? 'بتستقبل طلبات' : 'مش بتستقبل طلبات'}</span>
              </div>
            </div>
          ) : null}
          <div className="side-btns">
            <button className="icon-btn" onClick={toggle} title={mode === 'dark' ? 'الوضع الفاتح' : 'الوضع الليلي'}>
              <Ico e={mode === 'dark' ? '☀' : '🌙'} />
            </button>
            <button className="icon-btn" onClick={() => void logout()} title="خروج">
              <Ico e="🚪" />
            </button>
          </div>
        </div>
      </aside>

      {/* الموبايل: شريط فوق + تنقّل تحت */}
      <header className="topbar">
        <div className="brand">
          <OrbitLogo size={34} />
          <div className="brand-name">TASKAYA</div>
        </div>
        <div className="side-btns">
          <button className="icon-btn" onClick={toggle} aria-label="تغيير الوضع">
            <Ico e={mode === 'dark' ? '☀' : '🌙'} />
          </button>
          <button className="icon-btn" onClick={() => void logout()} aria-label="خروج">
            <Ico e="🚪" />
          </button>
        </div>
      </header>

      <main className="main">
        <Outlet />
      </main>

      <nav className="bottom-nav">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end className={({ isActive }) => `bn-item${isActive ? ' on' : ''}`}>
            <Ico e={n.e} size={20} />
            <span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
