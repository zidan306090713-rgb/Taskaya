import type { CSSProperties } from 'react';
import { statusOf } from '../lib/status';

export function StatusBadge({ status }: { status: string }) {
  const s = statusOf(status);
  return (
    <span className="badge" style={{ '--c': s.color } as CSSProperties}>
      <i />
      {s.ar}
    </span>
  );
}
