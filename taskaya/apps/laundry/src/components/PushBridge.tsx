import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUid } from '../lib/auth';
import { useToast } from '../lib/toast';
import { enablePush, pushSupported, syncPush, type PushState } from '../lib/webpush';
import { Ico } from './Ico';

// شريط "فعّل التنبيهات" + بيسمع الـ service worker (إشعار وصل → حدّث الطلبات، دوسة على إشعار → افتح الطلب)
export function PushBridge() {
  const uid = useUid();
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  const [state, setState] = useState<PushState>('on');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!uid) return;
    let alive = true;
    syncPush()
      .then((s) => alive && setState(s))
      .catch(() => alive && setState('off'));
    return () => {
      alive = false;
    };
  }, [uid]);

  useEffect(() => {
    if (!pushSupported()) return;
    const onMsg = (e: MessageEvent) => {
      const m = e.data as { type?: string; url?: string } | null;
      if (m?.type === 'taskaya:refresh' || m?.type === 'taskaya:open') {
        void qc.invalidateQueries({ queryKey: ['orders'] });
        void qc.invalidateQueries({ queryKey: ['posts'] });
      }
      if (m?.type === 'taskaya:open' && m.url?.startsWith('/')) {
        nav(m.url);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  }, [qc, nav]);

  if (state === 'on' || state === 'unsupported') return null;

  const turnOn = async () => {
    setBusy(true);
    try {
      const s = await enablePush();
      setState(s);
      if (s === 'on') toast('تمام! هيوصلك تنبيه مع كل طلب جديد');
    } catch {
      toast('مقدرناش نفعّل التنبيهات، جرّب تاني', 'error');
    }
    setBusy(false);
  };

  return (
    <div className={`push-bar${state === 'denied' ? ' denied' : ''}`}>
      <span className="push-ic"><Ico e="🔔" size={20} /></span>
      <div className="push-txt">
        <b>{state === 'denied' ? 'التنبيهات مقفولة من المتصفح' : 'فعّل التنبيهات'}</b>
        <span>
          {state === 'denied'
            ? 'افتحها من علامة القفل 🔒 جنب عنوان الموقع ← الإشعارات ← سماح، وبعدين حدّث الصفحة'
            : 'عشان يوصلك كل طلب جديد فورًا، حتى لو البوابة مقفولة'}
        </span>
      </div>
      {state === 'off' ? (
        <button className="btn primary sm" onClick={() => void turnOn()} disabled={busy}>
          {busy ? '…' : 'فعّل'}
        </button>
      ) : null}
    </div>
  );
}
