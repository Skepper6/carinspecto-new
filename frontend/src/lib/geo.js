// Location stamp for inspection photos. The camera keeps a GPS watch running while it is open, so each shot is tagged
// instantly with the latest fix: { lat, lng, acc (metres), at (ISO time of the photo) }. A canvas JPEG carries no EXIF,
// so the stamp is saved next to the photo (photo.geo for general photos, cell.photoGeo[i] for checkpoint photos).
import { useEffect, useRef, useState } from 'react';

export function useGeoWatch(active) {
  const last = useRef(null);
  const [state, setState] = useState('idle');   // idle | waiting | ok | denied | unavailable
  useEffect(() => {
    if (!active) return undefined;
    if (!navigator.geolocation) { setState('unavailable'); return undefined; }
    setState(last.current ? 'ok' : 'waiting');
    const id = navigator.geolocation.watchPosition(
      (p) => { last.current = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy) }; setState('ok'); },
      (e) => setState(e.code === 1 ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [active]);
  // the stamp for a photo taken right now (null when no fix was ever obtained)
  const stamp = () => (last.current ? { ...last.current, at: new Date().toISOString() } : null);
  return { state, stamp, accuracy: last.current?.acc };
}
