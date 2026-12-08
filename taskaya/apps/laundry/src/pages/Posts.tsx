import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Ico } from '../components/Ico';
import { SkText } from '../components/Skeleton';
import { useUid } from '../lib/auth';
import { bookingForPost, sendPostOffer, signPostImages, withdrawPostOffer, type Post } from '../lib/data';
import { ago, km, money, toNum } from '../lib/format';
import { isFreshPost, useOrders, usePosts } from '../lib/queries';
import { useToast } from '../lib/toast';

type Filter = 'new' | 'mine' | 'closed';

// عرضي لسه شغال (مستني / اتقبل) على منشور مفتوح أو عرضي اللي اتقبل
const isMine = (p: Post) => !!p.myOffer && p.myOffer.status !== 'withdrawn' && (p.status === 'open' || p.myOffer.status === 'accepted');
const isOpen = (p: Post) => p.status === 'open' && Date.parse(p.expiresAt) > Date.now();

const FILTERS: { key: Filter; ar: string; test: (p: Post) => boolean; empty: string }[] = [
  { key: 'new', ar: 'جديدة (مبعتش عرض)', test: isFreshPost, empty: 'مفيش منشورات جديدة دلوقتي — أول ما عميل ينشر هيوصلك تنبيه' },
  { key: 'mine', ar: 'عروضي', test: isMine, empty: 'لسه مبعتّش عروض على منشورات مفتوحة' },
  { key: 'closed', ar: 'منتهية', test: (p) => !isFreshPost(p) && !isMine(p), empty: 'مفيش منشورات منتهية' },
];

// "فاضل ٣١ ساعة"
function timeLeft(iso: string): string | null {
  const ms = Date.parse(iso) - Date.now();
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3_600_000);
  if (h >= 1) return `فاضل ${h.toLocaleString('ar-EG')} ساعة`;
  return `فاضل ${Math.max(1, Math.ceil(ms / 60_000)).toLocaleString('ar-EG')} دقيقة`;
}

const STATE: Record<string, { ar: string; color: string }> = {
  pending: { ar: 'عرضك مستني العميل', color: '#D97706' },
  accepted: { ar: 'العميل قبل عرضك 🎉', color: '#16A34A' },
  rejected: { ar: 'العميل اختار عرض تاني', color: '#64748B' },
  withdrawn: { ar: 'سحبت عرضك', color: '#64748B' },
};

function postBadge(p: Post): { ar: string; color: string } {
  if (p.myOffer && p.myOffer.status !== 'withdrawn') return STATE[p.myOffer.status];
  const left = isOpen(p) ? timeLeft(p.expiresAt) : null;
  if (left) return { ar: left, color: 'var(--accent)' };
  return { ar: p.status === 'accepted' ? 'العميل اختار مغسلة' : p.status === 'closed' ? 'العميل قفله' : 'خلص وقته', color: '#64748B' };
}

function useImages(posts: Post[]) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = posts.flatMap((p) => p.images).join('|');
  useEffect(() => {
    const paths = key ? key.split('|') : [];
    if (!paths.length) return;
    let alive = true;
    void signPostImages(paths).then((m) => alive && setUrls((u) => ({ ...u, ...m })));
    return () => {
      alive = false;
    };
  }, [key]);
  return urls;
}

export default function Posts() {
  const q = usePosts();
  const [params, setParams] = useSearchParams();
  const [zoom, setZoom] = useState<string | null>(null);
  const list = q.data ?? [];
  const urls = useImages(list);
  const filter = (FILTERS.some((f) => f.key === params.get('f')) ? params.get('f') : 'new') as Filter;
  const cur = FILTERS.find((f) => f.key === filter)!;
  const counts = Object.fromEntries(FILTERS.map((f) => [f.key, list.filter(f.test).length])) as Record<Filter, number>;
  const shown = list.filter(cur.test);
  const openId = params.get('open');
  const open = list.find((p) => p.id === openId) ?? null;

  const patch = (p: Record<string, string | null>) =>
    setParams(
      (c) => {
        const n = new URLSearchParams(c);
        for (const [k, v] of Object.entries(p)) {
          if (v == null) n.delete(k);
          else n.set(k, v);
        }
        return n;
      },
      { replace: true },
    );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (zoom) setZoom(null);
      else if (openId) patch({ open: null });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow">{counts.new ? `${counts.new.toLocaleString('ar-EG')} منشور مستني عرضك` : 'العملاء بينشروا طلباتهم وانت تبعت عرضك'}</p>
          <h1>المنشورات</h1>
        </div>
        <div className="head-actions">
          <button className="btn ghost" onClick={() => void q.refetch()} disabled={q.isFetching}>
            <Ico e="🔄" className={q.isFetching ? 'spin' : ''} /> تحديث
          </button>
        </div>
      </div>

      <div className="od-note accent">
        <Ico e="ℹ" />
        <span>بيانات العميل (الاسم والتليفون والعنوان بالتفصيل) بتظهرلك بس لو قبل عرضك — ساعتها المنشور بيبقى طلب مؤكد في "الطلبات" بنفس السعر.</span>
      </div>

      <div className="toolbar">
        <div className="tabs" role="tablist">
          {FILTERS.map((f) => (
            <button key={f.key} role="tab" aria-selected={filter === f.key} className={`tab${filter === f.key ? ' on' : ''}`} onClick={() => patch({ f: f.key })}>
              {f.ar}
              {counts[f.key] ? <span className={`count${f.key === 'new' ? ' hot' : ''}`}>{counts[f.key].toLocaleString('ar-EG')}</span> : null}
            </button>
          ))}
        </div>
      </div>

      {q.isError ? (
        <div className="card empty">
          <Ico e="⚠" size={28} />
          <b>{q.error instanceof Error ? q.error.message : 'معرفناش نجيب المنشورات'}</b>
          <button className="btn ghost" onClick={() => void q.refetch()}>حاول تاني</button>
        </div>
      ) : null}

      <div className="order-list">
        {q.isPending ? [0, 1, 2].map((i) => <PostCardSkeleton key={i} />) : null}
        {!q.isPending && !q.isError && !shown.length ? (
          <div className="card empty">
            <span className="empty-ic"><Ico e="📥" size={26} /></span>
            <b>{cur.empty}</b>
          </div>
        ) : null}
        {shown.map((p) => (
          <PostCard key={p.id} p={p} urls={urls} selected={p.id === openId} onOpen={() => patch({ open: p.id })} onZoom={setZoom} />
        ))}
      </div>

      {open ? (
        <>
          <div className="scrim" onClick={() => patch({ open: null })} />
          <PostPanel key={open.id} p={open} urls={urls} onClose={() => patch({ open: null })} onZoom={setZoom} />
        </>
      ) : null}

      {zoom ? (
        <div className="pz" onClick={() => setZoom(null)} role="dialog" aria-label="الصورة">
          <img src={zoom} alt="" />
          <button className="od-close" aria-label="قفل" onClick={() => setZoom(null)}><Ico e="✕" /></button>
        </div>
      ) : null}
    </div>
  );
}

function Thumbs({ p, urls, onZoom, big }: { p: Post; urls: Record<string, string>; onZoom: (u: string) => void; big?: boolean }) {
  if (!p.images.length) return null;
  return (
    <div className={`pthumbs${big ? ' big' : ''}`}>
      {p.images.map((img) =>
        urls[img] ? (
          <button
            key={img}
            className="pthumb"
            onClick={(e) => {
              e.stopPropagation();
              onZoom(urls[img]);
            }}
            aria-label="كبّر الصورة"
          >
            <img src={urls[img]} alt="" loading="lazy" />
          </button>
        ) : (
          <span key={img} className="pthumb sk" />
        ),
      )}
    </div>
  );
}

function PostCard({ p, urls, selected, onOpen, onZoom }: { p: Post; urls: Record<string, string>; selected: boolean; onOpen: () => void; onZoom: (u: string) => void }) {
  const b = postBadge(p);
  const fresh = isFreshPost(p);
  return (
    <div
      role="button"
      tabIndex={0}
      className={`card order-card post-card${selected ? ' selected' : ''}${fresh ? ' is-new' : ''}`}
      style={{ '--c': b.color } as CSSProperties}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) onOpen();
      }}
    >
      <div className="oc-top">
        <span className="oc-num">#{p.number}</span>
        <span className="pbadge" style={{ '--c': b.color } as CSSProperties}>{b.ar}</span>
      </div>
      <p className="oc-text post-text">{p.body}</p>
      <Thumbs p={p} urls={urls} onZoom={onZoom} />
      <div className="oc-foot">
        <div className="oc-meta">
          <span><Ico e="🕒" />{ago(p.createdAt)}</span>
          {p.area ? <span><Ico e="📍" />{p.area}</span> : null}
          {p.distanceKm != null ? <span>{km(p.distanceKm)}</span> : null}
          <span><Ico e="🏷" />{p.offersCount ? `${p.offersCount.toLocaleString('ar-EG')} عرض` : 'مفيش عروض لسه'}</span>
        </div>
        {p.myOffer && p.myOffer.status !== 'withdrawn' ? (
          <span className="oc-price">{money(p.myOffer.price)}</span>
        ) : fresh ? (
          <span className="quick primary"><Ico e="🏷" /> ابعت عرض</span>
        ) : null}
      </div>
    </div>
  );
}

function PostCardSkeleton() {
  return (
    <div className="card order-card sk-static" aria-busy="true">
      <div className="oc-top">
        <span className="oc-num"><SkText w={40} /></span>
        <span className="sk" style={{ width: 96, height: 24, borderRadius: 999 }} />
      </div>
      <p className="oc-text">
        <SkText w="92%" />
        <br />
        <SkText w="60%" />
      </p>
      <div className="pthumbs">
        <span className="pthumb sk" />
        <span className="pthumb sk" />
      </div>
      <div className="oc-foot">
        <div className="oc-meta">
          <span><SkText w={70} /></span>
          <span><SkText w={50} /></span>
        </div>
        <span className="sk" style={{ width: 96, height: 32, borderRadius: 10, flexShrink: 0 }} />
      </div>
    </div>
  );
}

function Line({ label, hint, tone, children }: { label: ReactNode; hint?: ReactNode; tone?: 'ok' | 'accent' | 'muted' | 'strong'; children: ReactNode }) {
  return (
    <div className={`bl${tone ? ` ${tone}` : ''}`}>
      <span className="bl-label">
        {label}
        {hint ? <small>{hint}</small> : null}
      </span>
      <span className="bl-val">{children}</span>
    </div>
  );
}

// ===== لوحة المنشور: الكلام كله + الصور + عرضك (إرسال / تعديل / سحب) =====
function PostPanel({ p, urls, onClose, onZoom }: { p: Post; urls: Record<string, string>; onClose: () => void; onZoom: (u: string) => void }) {
  const uid = useUid();
  const qc = useQueryClient();
  const toast = useToast();
  const orders = useOrders();
  const mine = p.myOffer && p.myOffer.status !== 'withdrawn' ? p.myOffer : null;
  const open = isOpen(p);
  const canEdit = open && (!mine || mine.status === 'pending');
  const [editing, setEditing] = useState(open && !mine);
  const [price, setPrice] = useState(mine ? String(mine.price) : '');
  const [note, setNote] = useState(mine?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sureWithdraw, setSureWithdraw] = useState(false);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const b = postBadge(p);

  // عرضي اتقبل → نجيب رقم الطلب عشان "افتح الطلب"
  useEffect(() => {
    if (mine?.status !== 'accepted') return;
    let alive = true;
    void bookingForPost(p.id).then((id) => alive && setBookingId(id));
    return () => {
      alive = false;
    };
  }, [mine?.status, p.id]);

  // نسبة العمولة: آخر نسبة ثبتها السيرفر على طلباتي (تقريبية — النهائية بتتحسب لما العميل يقبل)
  const rate = (orders.data?.list ?? []).find((o) => o.commissionRate != null)?.commissionRate ?? null;
  const n = toNum(price) > 0 ? toNum(price) : 0;
  const fee = rate != null ? Math.round(n * rate) / 100 : null;

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ['posts', uid] });
  };

  const submit = async () => {
    setErr('');
    const v = toNum(price);
    if (!(v > 0)) return setErr('اكتب سعر صحيح');
    setBusy(true);
    const e = await sendPostOffer(p.id, v, note);
    setBusy(false);
    if (e) {
      setErr(e);
      void refresh();
      return;
    }
    toast(mine ? 'عرضك اتعدّل' : 'عرضك اتبعت للعميل');
    setEditing(false);
    await refresh();
  };

  const withdraw = async () => {
    setErr('');
    setBusy(true);
    const e = await withdrawPostOffer(p.id);
    setBusy(false);
    setSureWithdraw(false);
    if (e) {
      setErr(e);
      void refresh();
      return;
    }
    toast('سحبت عرضك');
    setPrice('');
    setNote('');
    setEditing(true);
    await refresh();
  };

  return (
    <aside className="drawer od" role="dialog" aria-label={`منشور رقم ${p.number}`}>
      <header className="od-hero">
        <div className="od-top">
          <div className="od-title">
            <span className="od-eyebrow"><Ico e="🕒" /> اتنشر {ago(p.createdAt)}</span>
            <h2>منشور <span className="num">#{p.number}</span></h2>
          </div>
          <button className="od-close" onClick={onClose} aria-label="قفل (Esc)" title="قفل (Esc)">
            <Ico e="✕" />
          </button>
        </div>
        <div className="od-pills">
          <span className="od-pill status"><i style={{ background: b.color }} />{b.ar}</span>
          {p.area ? <span className="od-pill"><Ico e="📍" />{p.area}{p.distanceKm != null ? ` · ${km(p.distanceKm)}` : ''}</span> : null}
          <span className="od-pill"><Ico e="🏷" />{p.offersCount ? `${p.offersCount.toLocaleString('ar-EG')} عرض مستني` : 'مفيش عروض لسه'}</span>
        </div>
      </header>

      <div className="od-body">
        <section className="od-card od-req">
          <div className="od-sec"><Ico e="📝" /> العميل كاتب</div>
          <p>{p.body}</p>
          <Thumbs p={p} urls={urls} onZoom={onZoom} big />
        </section>

        {mine?.status === 'accepted' ? (
          <div className="od-note accent">
            <Ico e="✅" />
            <span>
              العميل قبل عرضك بـ {money(mine.price)} — المنشور بقى طلب مؤكد وبيانات العميل ظهرتلك.{' '}
              {bookingId ? <Link to={`/orders?open=${bookingId}`}>افتح الطلب ←</Link> : null}
            </span>
          </div>
        ) : null}
        {mine?.status === 'rejected' ? (
          <div className="od-note">
            <Ico e="ℹ" />
            <span>العميل اختار عرض تاني على المنشور ده. شكرًا على عرضك ({money(mine.price)}).</span>
          </div>
        ) : null}
        {!open && !mine ? (
          <div className="od-note">
            <Ico e="⏳" />
            <span>المنشور ده مبقاش بيستقبل عروض.</span>
          </div>
        ) : null}

        {mine && !editing && mine.status === 'pending' ? (
          <section className="od-card">
            <div className="od-sec"><Ico e="🏷" /> عرضك</div>
            <Line label="السعر" hint={mine.note ? `«${mine.note}»` : undefined}>{money(mine.price)}</Line>
            <p className="muted small">العميل بيقارن العروض — تقدر تعدّل أو تسحب عرضك طول ما المنشور مفتوح ({timeLeft(p.expiresAt) ?? 'خلص وقته'}).</p>
          </section>
        ) : null}

        {canEdit && editing ? (
          <section className="od-card od-form">
            <div className="od-sec"><Ico e="🧮" /> {mine ? 'عدّل عرضك' : 'عرض سعر'}</div>
            <label className="field total">
              <span>السعر الكلي (جنيه)</span>
              <input
                inputMode="decimal"
                dir="ltr"
                value={price}
                autoFocus
                onChange={(e) => setPrice(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void submit();
                }}
                placeholder="0"
              />
            </label>
            {n > 0 ? (
              <div className="qp">
                <Line label="هتاخد من العميل كاش">{money(n)}</Line>
                {fee != null ? (
                  <>
                    <Line tone="muted" label={`عمولة تاسكاية (${rate!.toLocaleString('ar-EG')}٪ تقريبًا)`}>− {money(fee)}</Line>
                    <Line tone="strong" label="يفضلك">{money(n - fee)}</Line>
                  </>
                ) : (
                  <p className="muted small">عمولة تاسكاية بتتخصم من السعر ده لما العميل يقبل.</p>
                )}
              </div>
            ) : null}
            <label className="field">
              <span>ملاحظة للعميل (اختياري)</span>
              <textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلاً: شامل الاستلام والتوصيل، والسعر النهائي بعد القياس" />
            </label>
            <p className="muted small">لو العميل قبل عرضك، المنشور هيبقى طلب مؤكد في "الطلبات" بالسعر ده على طول.</p>
          </section>
        ) : null}

        {err ? <div className="od-note danger"><Ico e="⚠" /><span>{err}</span></div> : null}
      </div>

      {canEdit ? (
        <div className="od-foot">
          {editing ? (
            <>
              {mine ? <button className="btn ghost" onClick={() => setEditing(false)} disabled={busy}>رجوع</button> : null}
              <button className="btn primary grow" onClick={() => void submit()} disabled={busy}>
                <Ico e="📨" /> {busy ? 'جاري الإرسال…' : `${mine ? 'حفظ التعديل' : 'إرسال العرض'}${n > 0 ? ` · ${money(n)}` : ''}`}
              </button>
            </>
          ) : sureWithdraw ? (
            <>
              <button className="btn ghost" onClick={() => setSureWithdraw(false)} disabled={busy}>رجوع</button>
              <button className="btn danger grow" onClick={() => void withdraw()} disabled={busy}>
                <Ico e="🚫" /> {busy ? '…' : 'أيوه، اسحب العرض'}
              </button>
            </>
          ) : (
            <>
              <button className="btn danger-ghost" onClick={() => setSureWithdraw(true)} disabled={busy}>
                <Ico e="🚫" /> اسحب
              </button>
              <button className="btn primary grow" onClick={() => setEditing(true)} disabled={busy}>
                <Ico e="✏" /> عدّل العرض
              </button>
            </>
          )}
        </div>
      ) : null}
    </aside>
  );
}
