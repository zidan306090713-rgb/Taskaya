import { Skeleton } from '../components/Skeleton';
import { Ico } from '../components/Ico';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import NewProviderModal from '../components/NewProviderModal';
import ProviderModal, { ProviderLogo } from '../components/ProviderModal';
import ServiceRequests from '../components/ServiceRequests';
import { awayActive, fetchProviders, hasLocation, isOpen, P_ORDER, P_STATUS, type PStatus } from '../lib/providers';
import { UNIT_LABEL } from '../lib/laundryOps';
import { countServiceRequests } from '../lib/serviceRequests';

type Tab = 'all' | PStatus | 'services';

export default function Providers() {
  const { data, isLoading, error } = useQuery({ queryKey: ['providers'], queryFn: fetchProviders });
  const { data: reqCount } = useQuery({ queryKey: ['service-requests-count'], queryFn: countServiceRequests });
  const [params, setParams] = useSearchParams();
  const [tab, setTabState] = useState<Tab>(params.get('tab') === 'services' ? 'services' : 'all');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(() => params.get('open'));
  const [adding, setAdding] = useState(false);
  const [noLoc, setNoLoc] = useState(false);
  const canEdit = useAuth().can('providers', true);

  const setTab = (t: Tab) => {
    setTabState(t);
    setParams(t === 'services' ? { tab: 'services' } : {}, { replace: true });
  };

  const counts = useMemo(() => {
    const m: Partial<Record<PStatus, number>> = {};
    for (const p of data ?? []) m[p.status] = (m[p.status] ?? 0) + 1;
    return m;
  }, [data]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data ?? []).filter((p) => {
      if (tab !== 'all' && p.status !== tab) return false;
      if (noLoc && hasLocation(p)) return false;
      if (!s) return true;
      return (
        p.business_name.toLowerCase().includes(s) ||
        (p.owner?.full_name ?? '').toLowerCase().includes(s) ||
        (p.owner?.phone ?? '').includes(s)
      );
    });
  }, [data, tab, q, noLoc]);
  const noLocCount = useMemo(() => (data ?? []).filter((p) => !hasLocation(p)).length, [data]);

  const open = (data ?? []).find((p) => p.id === openId) ?? null;

  return (
    <>
      <div className="sub-head">
        <h1 className="page-title" style={{ margin: 0 }}>المغاسل</h1>
        {canEdit ? <button className="btn btn-primary" onClick={() => setAdding(true)}>+ مغسلة جديدة</button> : null}
      </div>

      {tab !== 'services' ? (
        <div className="toolbar">
          <input className="inp search" placeholder="ابحث باسم النشاط، صاحب الحساب أو الموبايل" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      ) : null}

      <div className="tabs">
        <button className={`tab${tab === 'all' ? ' on' : ''}`} onClick={() => setTab('all')}>
          الكل <span className="count">{data?.length ?? 0}</span>
        </button>
        {P_ORDER.map((s) => (
          <button key={s} className={`tab${tab === s ? ' on' : ''}`} onClick={() => setTab(s)}>
            {P_STATUS[s].label} <span className="count">{counts[s] ?? 0}</span>
          </button>
        ))}
        <button className={`tab${tab === 'services' ? ' on' : ''}`} onClick={() => setTab('services')}>
          طلبات الخدمات <span className="count">{reqCount ?? 0}</span>
        </button>
        {tab !== 'services' ? (
          <button className={`chip noloc-chip${noLoc ? ' on' : ''}`} onClick={() => setNoLoc((v) => !v)}>
            <Ico e="📍" /> من غير موقع <span className="count">{noLocCount}</span>
          </button>
        ) : null}
      </div>

      {tab === 'services' ? (
        <ServiceRequests canEdit={canEdit} />
      ) : (
        <>
          {error ? <div className="alert">تعذّر التحميل: {(error as Error).message}</div> : null}
          {isLoading ? <Skeleton kind="cards" /> : null}
          {!isLoading && shown.length === 0 ? <div className="card muted">مفيش مغاسل هنا</div> : null}

          <div className="pgrid">
            {shown.map((p) => (
              <button key={p.id} className="pcard" onClick={() => setOpenId(p.id)}>
                <div className="pcard-cover" style={p.cover_url ? { backgroundImage: `url(${p.cover_url})` } : undefined} />
                <div className="pcard-body">
                  <ProviderLogo p={p} size={56} />
                  <div className="pcard-name">
                    {p.business_name} {p.is_verified ? <span title="موثّق" className="verified"><Ico e="✔" /></span> : null}
                  </div>
                  <div className="muted small">{p.owner?.full_name || '—'}</div>
                  <div className="pcard-meta">
                    <span className={`badge t-${P_STATUS[p.status].tone}`}>{P_STATUS[p.status].label}</span>
                    {p.is_featured ? <span className="badge t-amber"><Ico e="⭐" /> مميز</span> : null}
                    {isOpen(p) ? (
                      <span className="badge t-green">مفتوحة</span>
                    ) : (
                      <span className="badge t-gray" title={awayActive(p) ? 'مقفولة مؤقتاً' : undefined}>مقفولة</span>
                    )}
                    {!hasLocation(p) ? <span className="badge t-red" title="مش هتظهر «قريبة» في التطبيق"><Ico e="📍" /> مفيش موقع</span> : null}
                  </div>
                  <div className="pcard-ops muted small">
                    <span>{p.price_from != null ? `من ${Number(p.price_from).toLocaleString('en-US')} ج / ${UNIT_LABEL[p.price_unit ?? 'piece']}` : 'من غير سعر'}</span>
                    <span>نطاق {Number(p.service_radius_km)} كم</span>
                  </div>
                  <div className="pcard-foot">
                    <span><Ico e="★" /> {Number(p.rating_avg).toFixed(1)} <span className="muted">({p.rating_count})</span></span>
                    <span>{p.services.length} خدمة</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      {open ? <ProviderModal key={open.id} p={open} onClose={() => setOpenId(null)} /> : null}
      {adding ? <NewProviderModal onClose={() => setAdding(false)} /> : null}
    </>
  );
}
