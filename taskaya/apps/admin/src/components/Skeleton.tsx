// هيكل رمادي بيلمع مكان البيانات لحد ما توصل (بدل "جاري التحميل…")
type Kind = 'list' | 'table' | 'cards' | 'kpis' | 'page';

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

export function Skeleton({ kind = 'list', rows = 5 }: { kind?: Kind; rows?: number }) {
  if (kind === 'cards') {
    return (
      <div className="pgrid" aria-busy="true">
        {range(6).map((i) => (
          <div key={i} className="card sk-card">
            <div className="sk sk-cover" />
            <div className="sk sk-avatar" />
            <div className="sk sk-line w60" />
            <div className="sk sk-line w40" />
            <div className="sk-pills"><div className="sk sk-pill" /><div className="sk sk-pill" /></div>
          </div>
        ))}
      </div>
    );
  }
  if (kind === 'kpis') {
    return (
      <div className="sk-kpis" aria-busy="true">
        {range(4).map((i) => (
          <div key={i} className="card">
            <div className="sk sk-line w40" />
            <div className="sk sk-big" />
            <div className="sk sk-line w60" />
          </div>
        ))}
      </div>
    );
  }
  if (kind === 'table') {
    return (
      <div className="card" aria-busy="true">
        {range(rows).map((i) => (
          <div key={i} className="sk-row">
            <div className="sk sk-line w80" />
            <div className="sk sk-line w60" />
            <div className="sk sk-pill" />
            <div className="sk sk-line w50" />
          </div>
        ))}
      </div>
    );
  }
  if (kind === 'page') {
    return (
      <div aria-busy="true">
        <div className="sk sk-title" />
        <Skeleton kind="kpis" />
        <Skeleton kind="table" rows={4} />
      </div>
    );
  }
  return (
    <div className="card" aria-busy="true">
      {range(rows).map((i) => (
        <div key={i} className="sk-item">
          <div className="sk sk-avatar sm" />
          <div className="sk-col">
            <div className="sk sk-line w50" />
            <div className="sk sk-line w80" />
          </div>
        </div>
      ))}
    </div>
  );
}

// ===== قطع صغيرة بتتحط جوه التصميم الحقيقي (نفس الكلاسات = نفس المقاسات) =====

// سطر وهمي جوه نص (رقم KPI، خلية جدول...) بياخد ارتفاع السطر الحقيقي
export function SkText({ w = 60 }: { w?: number | string }) {
  return <span className="sk sk-txt" style={{ width: typeof w === 'number' ? `${w}px` : w }} aria-hidden="true" />;
}

// صفوف جدول وهمية تحت الـ thead الحقيقي
const CELL_W = ['70%', '55%', '80%', '45%', '65%', '50%'];
export function SkRows({ cols, rows = 6 }: { cols: number; rows?: number }) {
  return (
    <>
      {range(rows).map((r) => (
        <tr key={r} className="sk-static" aria-busy="true">
          {range(cols).map((c) => (
            <td key={c}><SkText w={CELL_W[(r + c) % CELL_W.length]} /></td>
          ))}
        </tr>
      ))}
    </>
  );
}

// أسطر mini-row (الرئيسية): أيقونة + سطرين
export function MiniRowsSkeleton({ rows = 3, logo = false }: { rows?: number; logo?: boolean }) {
  return (
    <div className="mini-list" aria-busy="true">
      {range(rows).map((i) => (
        <div key={i} className={logo ? 'top-l static sk-static' : 'mini-row sk-static'}>
          {logo ? <><span className="sk rank-n" /><span className="sk sk-avatar sm" /></> : <span className="sk sk-ic" />}
          <div className="mini-body">
            <div className="mini-top"><b><SkText w={`${60 - (i % 3) * 10}%`} /></b></div>
            <div className="muted small"><SkText w={`${45 + (i % 2) * 15}%`} /></div>
            {logo ? <div className="muted small"><SkText w="70%" /></div> : null}
          </div>
        </div>
      ))}
    </div>
  );
}

// خانات فورم وهمية: العنوان + خانة بنفس ارتفاع الـ input
export function FieldsSkeleton({ n = 4 }: { n?: number }) {
  return (
    <div aria-busy="true">
      {range(n).map((i) => (
        <div key={i} className="field">
          <span><SkText w={120 + (i % 2) * 40} /></span>
          <div className="sk sk-input" />
        </div>
      ))}
    </div>
  );
}
