import { useState } from 'react';
import { isShortMapsLink, parseCoords, RADIUS_MAX, RADIUS_MIN, type Ops } from '../lib/laundryOps';
import { Ico } from './Ico';
import MapPicker from './MapPicker';

// حقول "الموقع والتشغيل": خريطة + إحداثيات/لينك + موقعي + النطاق + السعر + المواعيد + طريقة الشغل
export default function LaundryOps({ v, onChange, disabled }: { v: Ops; onChange: (patch: Partial<Ops>) => void; disabled?: boolean }) {
  const [txt, setTxt] = useState('');
  const [msg, setMsg] = useState('');
  const [locating, setLocating] = useState(false);
  const r = Number(v.radius) || 0;

  const applyTxt = (s: string) => {
    setTxt(s);
    if (!s.trim()) return setMsg('');
    const c = parseCoords(s);
    if (c) {
      onChange(c);
      setMsg('');
    } else {
      setMsg(isShortMapsLink(s) ? 'اللينك المختصر مش بيتقري — افتحه في المتصفح وانسخ اللينك الطويل، أو انسخ الإحداثيات' : 'مش لاقي إحداثيات — اكتب زي 30.30, 31.75 أو الصق لينك جوجل ماب');
    }
  };

  const locate = () => {
    if (!navigator.geolocation) return setMsg('المتصفح مش بيدعم تحديد الموقع');
    setLocating(true);
    setMsg('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onChange({ lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6) });
      },
      () => {
        setLocating(false);
        setMsg('معرفناش نجيب موقعك — اسمح للمتصفح بالموقع');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <div className="lops">
      <MapPicker lat={v.lat} lng={v.lng} radiusKm={r} onPick={(lat, lng) => onChange({ lat, lng })} disabled={disabled} />
      <div className="lops-coords">
        <span className={v.lat == null ? 'lops-none' : ''} dir="ltr">
          <Ico e="📍" /> {v.lat == null || v.lng == null ? 'مفيش موقع — اضغط على الخريطة' : `${v.lat}, ${v.lng}`}
        </span>
        {v.lat != null && !disabled ? (
          <button type="button" className="mini" onClick={() => onChange({ lat: null, lng: null })}>مسح الموقع</button>
        ) : null}
      </div>
      <div className="lops-row">
        <input className="inp" dir="ltr" placeholder="30.30, 31.75 أو لينك جوجل ماب" value={txt} onChange={(e) => applyTxt(e.target.value)} />
        <button type="button" className="btn btn-neutral" disabled={locating} onClick={locate}>
          <Ico e="🎯" /> {locating ? '…' : 'موقعي الحالي'}
        </button>
      </div>
      {msg ? <div className="muted small lops-msg">{msg}</div> : null}

      <label className="field lops-radius">
        نطاق الخدمة (كم)
        <div className="lops-row">
          <input className="lops-range" type="range" min={RADIUS_MIN} max={RADIUS_MAX} step={1}
            value={Math.min(Math.max(r, RADIUS_MIN), RADIUS_MAX)} onChange={(e) => onChange({ radius: e.target.value })} />
          <input className="inp lops-num" dir="ltr" type="number" min={0.5} step={0.5} value={v.radius} onChange={(e) => onChange({ radius: e.target.value })} />
        </div>
      </label>

      <div className="field">
        السعر يبدأ من
        <div className="lops-row">
          <input className="inp" dir="ltr" inputMode="decimal" placeholder="مثلاً 25" value={v.priceFrom} onChange={(e) => onChange({ priceFrom: e.target.value })} />
          <div className="seg">
            <button type="button" className={v.priceUnit === 'piece' ? 'on' : ''} onClick={() => onChange({ priceUnit: 'piece' })}>بالقطعة</button>
            <button type="button" className={v.priceUnit === 'sqm' ? 'on' : ''} onClick={() => onChange({ priceUnit: 'sqm' })}>بالمتر²</button>
          </div>
        </div>
      </div>
      <label className="field">
        مواعيد الشغل
        <input className="inp" placeholder="مثلاً: يومياً 9ص – 11م ما عدا الجمعة" value={v.hours} onChange={(e) => onChange({ hours: e.target.value })} />
      </label>
      <label className="field">
        طريقة الشغل
        <textarea className="inp" rows={3} placeholder="بنستلم السجاد من البيت، بنغسله في 3 أيام…" value={v.how} onChange={(e) => onChange({ how: e.target.value })} />
      </label>
    </div>
  );
}
