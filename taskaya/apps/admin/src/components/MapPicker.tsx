import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';

// العاشر من رمضان — لو المغسلة لسه ملهاش موقع
const DEFAULT_CENTER: L.LatLngTuple = [30.2935, 31.7426];

const PIN = L.divIcon({ className: 'mp-pin', html: '<span></span>', iconSize: [28, 28], iconAnchor: [14, 28] });

type Props = {
  lat: number | null;
  lng: number | null;
  radiusKm: number;
  onPick: (lat: number, lng: number) => void;
  disabled?: boolean;
};

// خريطة Leaflet عادية (OpenStreetMap): ضغطة أو سحب الدبوس بيحدد الموقع، والدايرة = نطاق الخدمة
export default function MapPicker({ lat, lng, radiusKm, onPick, disabled }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const circle = useRef<L.Circle | null>(null);
  const pick = useRef(onPick);
  const off = useRef(!!disabled);

  useEffect(() => {
    pick.current = onPick;
    off.current = !!disabled;
  });

  // إنشاء الخريطة مرة واحدة
  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { center: DEFAULT_CENTER, zoom: 12, attributionControl: true });
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> &copy; Esri',
    }).addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => {
      if (!off.current) pick.current(+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6));
    });
    map.current = m;
    // الدرج بيفتح بأنيميشن → نعيد حساب المقاس
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current);
    return () => {
      ro.disconnect();
      m.remove();
      map.current = null;
      marker.current = null;
      circle.current = null;
    };
  }, []);

  // الدبوس + الدايرة
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (lat == null || lng == null) {
      marker.current?.remove();
      circle.current?.remove();
      marker.current = null;
      circle.current = null;
      return;
    }
    const p = L.latLng(lat, lng);
    const r = Math.max(radiusKm || 0, 0.1) * 1000;
    const first = !marker.current;
    if (!marker.current) {
      const mk = L.marker(p, { icon: PIN, draggable: true, autoPan: true }).addTo(m);
      mk.on('dragend', () => {
        const q = mk.getLatLng();
        pick.current(+q.lat.toFixed(6), +q.lng.toFixed(6));
      });
      marker.current = mk;
    } else marker.current.setLatLng(p);
    if (disabled) marker.current.dragging?.disable();
    else marker.current.dragging?.enable();
    if (!circle.current) {
      circle.current = L.circle(p, { radius: r, color: '#1F5BFF', weight: 2, fillOpacity: 0.12, interactive: false }).addTo(m);
    } else {
      circle.current.setLatLng(p);
      circle.current.setRadius(r);
    }
    if (first) m.fitBounds(circle.current.getBounds(), { padding: [20, 20], maxZoom: 15 });
    else if (!m.getBounds().contains(p)) m.setView(p, Math.max(m.getZoom(), 12));
  }, [lat, lng, radiusKm, disabled]);

  return <div ref={box} className="mp-map" dir="ltr" />;
}
