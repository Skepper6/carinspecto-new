import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, RefreshCw, Camera, Check } from 'lucide-react';
import { compressImage } from '../../lib/image';
import { useGeoWatch } from '../../lib/geo';

// Camera-only photo taking: a live camera view with a shutter button. No file picker, no drag & drop.
// Phones open the back camera. If the browser cannot give a live camera (e.g. an http address on a phone),
// it falls back to the phone's own camera app (capture="environment"), which still cannot pick from the gallery on most phones.
// `multi` keeps the camera open for several shots; otherwise it closes after one.
// Every photo is location-tagged: onCapture(dataUrl, geo) where geo = { lat, lng, acc, at } or null if the phone gave no location.
export default function CameraCapture({ open, onClose, onCapture, title, hint, multi = false, max = 760, quality = 0.6 }) {
  const video = useRef(null);
  const stream = useRef(null);
  const fallbackRef = useRef(null);
  const [facing, setFacing] = useState('environment');
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [flash, setFlash] = useState(false);
  const [taken, setTaken] = useState(0);
  const geo = useGeoWatch(open);
  const live = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  useEffect(() => {
    if (!open) return undefined;
    setTaken(0);
    const onKey = (e) => e.key === 'Escape' && closeRef.current?.();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open]);

  useEffect(() => {
    if (!open || !live) return undefined;
    let cancelled = false;
    setReady(false); setError('');
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((s) => {
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        stream.current = s;
        if (video.current) { video.current.srcObject = s; video.current.play().catch(() => {}); }
      })
      .catch((e) => {
        if (cancelled) return;
        setError(e?.name === 'NotAllowedError'
          ? 'Camera access is blocked. Allow the camera for this site in your browser settings, then try again.'
          : e?.name === 'NotFoundError' ? 'No camera was found on this device.' : 'Could not start the camera.');
      });
    return () => {
      cancelled = true;
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
    };
  }, [open, facing, live]);

  const shoot = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const scale = Math.min(1, max / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(v.videoWidth * scale); c.height = Math.round(v.videoHeight * scale);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    onCapture(c.toDataURL('image/jpeg', quality), geo.stamp());
    setFlash(true); setTimeout(() => setFlash(false), 180);
    setTaken((n) => n + 1);
    if (!multi) onClose();
  };

  const fromCameraApp = async (files) => {
    for (const f of [...files]) {
      try { onCapture(await compressImage(f, max, quality), geo.stamp()); } catch { /* unreadable image: skip */ }
    }
    if (!multi) onClose();
  };

  if (!open) return null;
  return createPortal(
    <div className="cam" role="dialog" aria-modal="true" aria-label={title || 'Camera'}>
      <header className="cam-head">
        <div><b>{title || 'Take photo'}</b>{hint && <span>{hint}</span>}
          <span className={`cam-geo ${geo.state}`}>{geo.state === 'ok' ? `Location on · ±${geo.accuracy ?? '?'} m` : geo.state === 'waiting' ? 'Finding location…' : geo.state === 'denied' ? 'Location blocked – photos will have no location' : 'Location unavailable'}</span></div>
        <button className="cam-icon" onClick={onClose} aria-label="Close camera"><X size={20} /></button>
      </header>

      <div className="cam-view">
        {live && !error && <video ref={video} playsInline muted autoPlay onLoadedData={() => setReady(true)} />}
        {live && !error && !ready && <i className="spinner" />}
        {flash && <div className="cam-flash" />}
        {(error || !live) && (
          <div className="cam-msg">
            <Camera size={30} />
            <p>{error || 'Live camera is not available in this browser.'}</p>
            {!live && (
              <>
                <button className="btn btn-primary" onClick={() => fallbackRef.current.click()}>Open camera</button>
                <input ref={fallbackRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { fromCameraApp(e.target.files); e.target.value = ''; }} />
              </>
            )}
          </div>
        )}
      </div>

      <footer className="cam-foot">
        <span className="cam-count">{multi && taken > 0 ? `${taken} taken` : ''}</span>
        <button className="cam-shutter" onClick={shoot} disabled={!ready || !!error} aria-label="Take photo"><i /></button>
        {multi && taken > 0
          ? <button className="cam-icon" onClick={onClose} aria-label="Done"><Check size={22} /></button>
          : <button className="cam-icon" onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))} disabled={!live || !!error} aria-label="Switch camera"><RefreshCw size={20} /></button>}
      </footer>
    </div>,
    document.body,
  );
}
