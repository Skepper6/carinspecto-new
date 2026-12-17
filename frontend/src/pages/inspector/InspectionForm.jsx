import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import {
  Car, CircleDot, Cog, Settings2, Activity, Camera, ClipboardCheck, ArrowLeft, ArrowRight, Save, Flag, Upload, Trash2, Check, AlertCircle, Cloud,
  Armchair, Zap, PaintBucket, Layers, Star, CheckCheck, X, MessageSquare, Plus, RefreshCw,
} from 'lucide-react';
import CameraCapture from '../../components/ui/CameraCapture';
import { useAuth } from '../../context/AuthContext';
import { useUI } from '../../context/UIContext';
import { useDB, saveInspection, startInspection, completeInspection, useFullInspection } from '../../lib/db';
import {
  sectionsForPlan, itemTotals, verdict, gradeItem, isAnswered, isGradedType, missingItems, passAllValues, PAINT_STATES, DEFECTS, findingLabel,
} from '../../lib/inspectionSchema';
import { PHOTO_CATEGORIES, PHOTO_SHOTS, COVER } from '../../lib/constants';
import { compressImage, checkUpload, DOC_ACCEPT } from '../../lib/image';
import { carName, fmtDate, fmtTime, uid, isoDate } from '../../lib/format';
import { DateField, SelectBox, Badge, EmptyState, PassFail, ScoreRing, StatusBadge, Textarea } from '../../components/ui/kit';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';

const ICONS = { Car, CircleDot, Cog, Settings2, Activity, Armchair, Zap, PaintBucket, Layers };

const readDataUrl = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });

// upload slot for reports (TBE test report, pre / post test drive scans): images or PDFs
function FilesRow({ item, cell, onChange, toast }) {
  const ref = useRef(null);
  const files = cell?.photos ?? [];
  const add = async (list) => {
    const out = [];
    for (const f of [...list]) {
      const problem = checkUpload(f, { pdf: true });
      if (problem) { toast.warn(problem); continue; }
      try { out.push(f.type === 'application/pdf' || /.pdf$/i.test(f.name) ? await readDataUrl(f) : await compressImage(f, 900, 0.7)); }
      catch { toast.error(`Could not read ${f.name}.`); }
    }
    if (out.length) onChange({ ...cell, photos: [...files, ...out] });
  };
  return (
    <div className="q">
      <div className="q-main">
        <span className="q-label">{item.label}</span>
        <button type="button" className="q-add" onClick={() => ref.current.click()}><Upload size={16} /> Upload PDF / image</button>
        <input ref={ref} type="file" accept={DOC_ACCEPT} multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      </div>
      {files.length > 0 && (
        <div className="q-extra"><div className="q-photos">
          {files.map((p, i) => (
            <span key={i} className="q-thumb">
              {p.startsWith('data:application/pdf') ? <span className="doc-chip">PDF</span> : <img src={p} alt="" />}
              <button aria-label="Remove file" onClick={() => onChange({ ...cell, photos: files.filter((_, k) => k !== i) })}><X size={12} /></button>
            </span>
          ))}
        </div></div>
      )}
    </div>
  );
}

// picked from a calendar dropdown, never typed: month + year (stored as MM-YYYY, the format the report prints)
function MonthPicker({ value, onChange }) {
  const m = /^(\d{2})-(\d{4})$/.exec(value ?? '');
  return (
    <DateField monthOnly label="Manufacturing date" placeholder="Select month & year" min="1990-01-01" max={isoDate()}
      value={m ? `${m[2]}-${m[1]}-01` : ''}
      onChange={(d) => onChange(d ? `${d.slice(5, 7)}-${d.slice(0, 4)}` : '')} />
  );
}

function ItemRow({ item, cell, onChange, toast }) {
  const [cam, setCam] = useState(false);
  const set = (patch) => onChange({ ...cell, ...patch });
  const g = gradeItem(item, cell);
  const showExtras = g === 'fail' || item.type === 'panel';
  const findings = g === 'fail' && item.type !== 'panel' && item.type !== 'multi' ? item.defects : null;
  if (item.type === 'files') return <FilesRow item={item} cell={cell} onChange={onChange} toast={toast} />;

  // functional update: several shots can arrive before the row re-renders
  const addPhoto = (src) => onChange((c) => ({ ...c, photos: [...(c?.photos ?? []), src] }));
  const notePlaceholder = item.noPhoto
    ? 'Describe the noise – where it comes from and when you hear it (shown in the report)…'
    : g === 'fail' ? (findings?.length ? 'Additional comments (shown in the report)…' : 'Describe the issue (shown in the report)…') : 'Notes (optional)';

  return (
    <div className={`q ${g === 'fail' ? 'q-fail' : ''}`}>
      <div className="q-main">
        <span className="q-label">{item.no ? <em className="q-no">{item.no}</em> : null}{item.label}</span>
        {item.type === 'pf' && <PassFail value={cell?.v} onChange={(v) => set({ v })} />}
        {item.type === 'select' && (
          <SelectBox className="input" value={cell?.v ?? ''} onChange={(e) => set({ v: e.target.value || undefined })}>
            <option value="">Select</option>{item.options.map((o) => <option key={o}>{o}</option>)}
          </SelectBox>
        )}
        {item.type === 'select' && cell?.v === 'Other' && <input className="input" autoFocus placeholder="Please specify" value={cell?.other ?? ''} onChange={(e) => set({ other: e.target.value })} style={{ gridColumn: '2' }} />}
        {item.type === 'number' && <input className="input" type="number" min="0" step="any" value={cell?.v ?? ''} onChange={(e) => set({ v: e.target.value === '' ? undefined : Number(e.target.value) })} />}
        {item.type === 'month' && <MonthPicker value={cell?.v} onChange={(v) => set({ v })} />}
        {item.type === 'text' && <input className="input" value={cell?.v ?? ''} placeholder={item.placeholder} onChange={(e) => set({ v: e.target.value })} />}
        {item.type === 'panel' && (
          <SelectBox className="input" value={cell?.v ?? ''} onChange={(e) => set({ v: e.target.value || undefined, defects: cell?.defects ?? [] })}>
            <option value="">Select</option>{PAINT_STATES.map((o) => <option key={o}>{o}</option>)}
          </SelectBox>
        )}
        {item.type === 'multi' && (
          <div className="chips tight">
            <button type="button" className={`chip ${Array.isArray(cell?.v) && cell.v.length === 0 ? 'on ok' : ''}`} onClick={() => set({ v: [] })}>None</button>
            {item.options.map((o) => {
              const on = cell?.v?.includes(o);
              return <button key={o} type="button" className={`chip ${on ? 'on bad' : ''}`} onClick={() => set({ v: on ? cell.v.filter((x) => x !== o) : [...(cell?.v ?? []), o] })}>{o}</button>;
            })}
          </div>
        )}
      </div>

      {item.type === 'panel' && cell?.v && (
        <div className="q-panel">
          <span className="muted small">Defects</span>
          <div className="chips tight">
            {DEFECTS.map(([code, name]) => {
              const on = cell.defects?.includes(code);
              return <button key={code} type="button" className={`chip ${on ? 'on bad' : ''}`} onClick={() => set({ defects: on ? cell.defects.filter((x) => x !== code) : [...(cell.defects ?? []), code] })}>{name}</button>;
            })}
          </div>
          <label className="micron"><span className="muted small">Paint µm</span><input className="input" type="number" min="0" value={cell?.micron ?? ''} onChange={(e) => set({ micron: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
        </div>
      )}

      {showExtras && (
        <div className="q-extra">
          {findings?.length > 0 && (
            <div className="q-panel">
              <span className="muted small">Findings</span>
              <div className="chips tight">
                {findings.map((fd) => {
                  const label = findingLabel(fd); const on = cell?.defects?.includes(label);
                  return <button key={label} type="button" className={`chip ${on ? 'on bad' : ''}`} onClick={() => set({ defects: on ? cell.defects.filter((x) => x !== label) : [...(cell?.defects ?? []), label] })}>{label}</button>;
                })}
              </div>
            </div>
          )}
          <input className="input q-note" placeholder={notePlaceholder} value={cell?.note ?? ''} onChange={(e) => set({ note: e.target.value })} />
          {item.noPhoto ? (
            <p className="q-nophoto"><MessageSquare size={14} /> Noises can’t be photographed – use the comment above.</p>
          ) : (
            <div className="q-photos">
              {(cell?.photos ?? []).map((p, i) => (
                <span key={i} className="q-thumb"><img src={p} alt="" /><button aria-label="Remove photo" onClick={() => set({ photos: cell.photos.filter((_, k) => k !== i) })}><X size={12} /></button></span>
              ))}
              <button type="button" className="q-add" onClick={() => setCam(true)}><Camera size={16} /> Take photo</button>
            </div>
          )}
        </div>
      )}
      {!item.noPhoto && <CameraCapture open={cam} multi onClose={() => setCam(false)} onCapture={addPhoto} title={item.label} hint="Photograph the defect up close" max={640} quality={0.55} />}
    </div>
  );
}

// The lists only carry inspections without photos, so the full record is loaded before the form is built from it.
export default function InspectionForm() {
  const { id } = useParams();
  const booking = useDB((s) => s.bookings.find((b) => b.id === id));
  const full = useFullInspection(booking ? id : null);
  if (!full.ready) {
    return full.error
      ? <div className="page"><EmptyState title="Could not open this inspection" text={full.error} action={<Link to="/inspector/assignments"><Button>Back to assignments</Button></Link>} /></div>
      : <div className="boot"><i className="spinner" /></div>;
  }
  return <InspectionFormInner key={id} id={id} />;
}

function InspectionFormInner({ id }) {
  const nav = useNavigate();
  const { user } = useAuth();
  const { toast } = useUI();
  const booking = useDB((s) => s.bookings.find((b) => b.id === id));
  const plan = useDB((s) => s.plans.find((p) => p.id === booking?.planId));
  const stored = useDB((s) => s.inspections[id]);

  const [data, setData] = useState(() => {
    const d = structuredClone(stored?.data ?? {});
    const vt = booking?.car?.type;
    if (vt && !d.summary?.vehicleType && ['Sedan', 'SUV', 'Hatchback', 'Coupe', 'Pickup'].includes(vt)) d.summary = { ...d.summary, vehicleType: { v: vt } };
    return d;
  });
  const [photos, setPhotos] = useState(() => stored?.photos ?? []);
  const [comment, setComment] = useState(() => stored?.comment ?? '');
  const [step, setStep] = useState(0);
  const [saved, setSaved] = useState(stored?.updatedAt ?? null);
  const [dirty, setDirty] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [shotCat, setShotCat] = useState(COVER);
  const [camFor, setCamFor] = useState(null);   // { category, shot, tip } – shot null = extra photo
  const started = useRef(false);
  const tabsRef = useRef(null);
  const mainRef = useRef(null);

  const completed = stored?.status === 'completed';
  const allowed = booking && booking.inspectorId === user.id && booking.status !== 'cancelled';

  useEffect(() => {
    if (allowed && !started.current && booking.status === 'assigned') {
      started.current = true;
      startInspection(id).then(() => toast.info('Inspection started – customer has been notified.')).catch((e) => toast.error(e.message || 'Could not start the inspection.'));
    }
  }, [allowed]); // eslint-disable-line

  const sections = useMemo(() => (plan ? sectionsForPlan(plan) : []), [plan]);
  const steps = [...sections.map((s) => ({ id: s.id, title: s.title, icon: ICONS[s.icon] ?? Car, section: s })), { id: 'photos', title: 'Photos', icon: Camera }, { id: 'finish', title: 'Comment & finish', icon: ClipboardCheck }];
  const cur = steps[step];
  const totals = plan ? itemTotals(plan, data) : { score: 0, progress: 0, pass: 0, fail: 0, na: 0 };

  const persist = async (silent) => {
    try {
      await saveInspection(id, { data, photos, comment });
      setSaved(new Date().toISOString()); setDirty(false);
      if (!silent) toast.success('Draft saved.');
      return true;
    } catch (e) {
      toast.error(e.message || 'Could not save your changes. Check your connection – they are still on this screen.');
      return false;
    }
  };
  useEffect(() => {
    if (!dirty || completed) return;
    const t = setTimeout(() => persist(true), 1500);
    return () => clearTimeout(t);
  }, [data, photos, comment, dirty]); // eslint-disable-line

  // desktop (1200px+) keeps the original layout; tablets and phones get the compact header + tabs
  const WIDE = '(min-width: 1200px)';
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // keep the open tab visible in the scrolling tab bar
  useEffect(() => {
    const el = tabsRef.current?.querySelector('[aria-selected="true"]');
    if (el) el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [step]);

  if (!booking || !allowed) {
    return <div className="page"><EmptyState title="Inspection not available" text="This booking is not assigned to you or no longer exists." action={<Link to="/inspector/assignments"><Button>Back to assignments</Button></Link>} /></div>;
  }

  // `cell` may be a function of the current cell (used when photos arrive one after another)
  const setCell = (sid, iid, cell) => { setData((d) => ({ ...d, [sid]: { ...d[sid], [iid]: typeof cell === 'function' ? cell(d[sid]?.[iid]) : cell } })); setDirty(true); };
  const markAllPass = (s) => { setData((d) => ({ ...d, [s.id]: passAllValues(s, d[s.id]) })); setDirty(true); toast.success('Unanswered checks marked as pass – now flag the exceptions.'); };
  const goStep = (i) => { setStep(i); if (!wide && mainRef.current && mainRef.current.getBoundingClientRect().top < 0) mainRef.current.scrollIntoView({ block: 'start' }); };

  // A named shot replaces the earlier photo of that shot (retake); the cover is always a single photo; extras are added.
  const shotPhoto = (category, shot) => (category === COVER ? photos.find((p) => p.category === COVER) : photos.find((p) => p.category === category && p.shot === shot));
  const extrasOf = (category) => {
    const names = new Set((PHOTO_SHOTS[category] ?? []).map(([s]) => s));
    return category === COVER ? [] : photos.filter((p) => p.category === category && !names.has(p.shot));
  };
  const addShot = (src) => {
    const { category, shot } = camFor;
    const ph = { id: uid('ph'), category, src, ...(shot ? { shot } : {}) };
    setPhotos((ps) => {
      const keep = category === COVER ? ps.filter((p) => p.category !== COVER) : shot ? ps.filter((p) => !(p.category === category && p.shot === shot)) : ps;
      return [...keep, ph];
    });
    setDirty(true);
  };
  const removePhoto = (id) => { setPhotos((ps) => ps.filter((p) => p.id !== id)); setDirty(true); };

  const missing = plan ? missingItems(plan, data) : [];
  const coverPhoto = photos.find((p) => p.category === COVER);
  if (!coverPhoto) missing.push('Take the cover photo (front ¾ view)');
  if (photos.length < 3) missing.push(`Add at least 3 photos (${photos.length} so far)`);
  if (comment.trim().length < 20) missing.push('Write an inspector comment (20+ characters)');

  const finish = async () => {
    if (!await persist(true)) return;
    try { await completeInspection(id); } catch (e) { toast.error(e.message || 'Could not complete the inspection.'); return; }
    toast.success('Inspection completed and report generated.', 'Nice work!');
    nav('/inspector/history');
  };
  const saveEdits = async () => { if (await persist(true)) toast.success('Changes saved to the report.'); };
  const v = verdict(totals.score);
  const secState = (s) => {
    const need = s.items.filter((it) => isGradedType(it) || it.req);
    const n = need.filter((it) => isAnswered(data[s.id]?.[it.id])).length;
    return n === need.length ? 'done' : n > 0 ? 'part' : '';
  };

  const stepState = (s) => (s.section ? secState(s.section) : s.id === 'photos' ? (photos.some((p) => p.category === COVER) && photos.length >= 3 ? 'done' : photos.length ? 'part' : '') : (comment.trim().length >= 20 ? 'done' : ''));

  let lastKey = '';
  return (
    <div className="page insp">
      {wide ? (
      // desktop: the original design – large title, score panel and section list on the left
      <div className="insp-head">
        <Link to="/inspector/assignments" className="back-link"><ArrowLeft size={16} /> Assignments</Link>
        <div className="insp-title">
          <div><h1>{carName(booking.car)}</h1><p className="muted">{booking.id} · {booking.car.reg} · {plan.name} plan · {fmtDate(booking.date)} {fmtTime(booking.time)}</p></div>
          <div className="insp-actions">
            <span className="autosave">{dirty ? <><Cloud size={14} /> Unsaved changes…</> : saved ? <><Check size={14} /> Saved {new Date(saved).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</> : null}</span>
            <StatusBadge status={completed ? 'completed' : 'ongoing'} />
            {completed ? <Button icon={Save} onClick={saveEdits} disabled={!dirty}>Save changes</Button> : <Button variant="outline" icon={Save} onClick={() => persist(false)}>Save draft</Button>}
          </div>
        </div>
      </div>
      ) : (<>
      {/* tablet & phone: compact header + section tabs */}
      <header className="insp-bar">
        <Link to="/inspector/assignments" className="insp-back" aria-label="Back to assignments" title="Back to assignments"><ArrowLeft size={18} /></Link>
        <div className="insp-id">
          <h1>{carName(booking.car)}</h1>
          <span className="insp-meta">{booking.id} · {booking.car.reg} · {plan.name} plan · {fmtDate(booking.date)} {fmtTime(booking.time)}</span>
        </div>
        <div className="insp-actions">
          <span className="autosave">{dirty ? <><Cloud size={14} /> Unsaved…</> : saved ? <><Check size={14} /> Saved {new Date(saved).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</> : null}</span>
          <StatusBadge status={completed ? 'completed' : 'ongoing'} />
          {completed ? <Button size="sm" icon={Save} onClick={saveEdits} disabled={!dirty}>Save changes</Button> : <Button size="sm" variant="outline" icon={Save} onClick={() => persist(false)}>Save draft</Button>}
        </div>
      </header>

      <div className="insp-stats">
        <span className="insp-scorechip"><b>{totals.score}</b>/100 <Badge tone={v.tone}>{v.label}</Badge></span>
        <div className="progress" aria-hidden="true"><i style={{ width: `${totals.progress}%` }} /></div>
        <span className="muted small">{totals.progress}% done · {totals.pass} pass · {totals.fail} defects · {totals.na} n/a</span>
      </div>

      <nav className="insp-tabs" role="tablist" aria-label="Inspection sections" ref={tabsRef}>
        {steps.map((s, i) => {
          const state = stepState(s);
          return (
            <button key={s.id} role="tab" aria-selected={i === step} className={`${i === step ? 'active' : ''} ${state}`} onClick={() => goStep(i)}>
              <span className="sn">{state === 'done' ? <Check size={13} /> : <s.icon size={13} />}</span>{s.title}
            </button>
          );
        })}
      </nav>
      </>)}

      <div className={wide ? 'insp-layout' : undefined}>
      {wide && (
        <aside className="insp-nav card">
          <div className="insp-score"><ScoreRing score={totals.score} size={92} label="score" /><div><Badge tone={v.tone}>{v.label}</Badge><p className="muted small">{totals.pass} pass · {totals.fail} defects · {totals.na} n/a</p></div></div>
          <div className="progress"><i style={{ width: `${totals.progress}%` }} /></div>
          <p className="muted small">{totals.progress}% of checklist completed</p>
          <ul>
            {steps.map((s, i) => {
              const state = stepState(s);
              return (
                <li key={s.id}>
                  <button className={`${i === step ? 'active' : ''} ${state}`} onClick={() => goStep(i)}>
                    <span className="sn">{state === 'done' ? <Check size={14} /> : <s.icon size={14} />}</span><em>{s.title}</em>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
      )}
      <div className="card insp-main" ref={mainRef}>
          <div className="card-body step-pane fwd" key={cur.id}>
            {cur.section && (
              <>
                <div className="row-between mb">
                  <div><h3>{cur.title}</h3><p className="muted small">Mark each checkpoint. Defects need a short note – add photos as evidence.</p></div>
                  <Button size="sm" variant="outline" icon={CheckCheck} onClick={() => markAllPass(cur.section)}>Mark unanswered as pass</Button>
                </div>
                <div className="q-list">
                  {cur.section.items.map((it) => {
                    const key = `${it.sub ?? ''}|${it.group ?? ''}`;
                    const head = key !== lastKey && (it.sub || it.group);
                    const subChanged = it.sub && !lastKey.startsWith(`${it.sub}|`);
                    lastKey = key;
                    return (
                      <div key={it.id}>
                        {subChanged && <h4 className="q-sub">{it.sub}</h4>}
                        {head && it.group && <div className="q-group">{it.group}</div>}
                        <ItemRow item={it} cell={data[cur.id]?.[it.id]} onChange={(c) => setCell(cur.id, it.id, c)} toast={toast} />
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {cur.id === 'photos' && (
              <>
                <h3>Photos</h3>
                <p className="muted small mb">Take each shot listed below with the camera. The shot name is printed under the photo in the report.</p>
                <div className="tabs shot-tabs" role="tablist" aria-label="Photo sections">
                  {PHOTO_CATEGORIES.map((c) => {
                    const shots = PHOTO_SHOTS[c] ?? [];
                    const done = shots.filter(([s]) => shotPhoto(c, s)).length;
                    const extra = extrasOf(c).length;
                    const full = shots.length > 0 && done === shots.length;
                    return (
                      <button key={c} role="tab" aria-selected={shotCat === c} className={shotCat === c ? 'active' : ''} onClick={() => setShotCat(c)}>
                        {full && <Check size={13} className="ok-ink" />}{c}
                        <em>{shots.length ? `${done}/${shots.length}` : extra}{shots.length && extra ? ` +${extra}` : ''}</em>
                      </button>
                    );
                  })}
                </div>

                <div className="shot-grid mt">
                  {(PHOTO_SHOTS[shotCat] ?? []).map(([name, tip]) => {
                    const p = shotPhoto(shotCat, name);
                    return p ? (
                      <figure key={name} className={`shot has ${shotCat === COVER ? 'is-cover' : ''}`}>
                        <img src={p.src} alt={name} />
                        {shotCat === COVER && <em className="cover-flag"><Star size={11} fill="currentColor" /> Cover</em>}
                        <figcaption><b>{name}</b></figcaption>
                        <div className="shot-tools">
                          <button title="Retake" aria-label={`Retake ${name}`} onClick={() => setCamFor({ category: shotCat, shot: name, tip })}><RefreshCw size={14} /></button>
                          <button className="danger" title="Delete" aria-label={`Delete ${name}`} onClick={() => removePhoto(p.id)}><Trash2 size={14} /></button>
                        </div>
                      </figure>
                    ) : (
                      <button key={name} className="shot empty" onClick={() => setCamFor({ category: shotCat, shot: name, tip })}>
                        <Camera size={22} /><b>{name}</b><span>{tip}</span>
                      </button>
                    );
                  })}
                  {extrasOf(shotCat).map((p) => (
                    <figure key={p.id} className="shot has">
                      <img src={p.src} alt={p.shot || 'Extra photo'} />
                      <figcaption><b>{p.shot || 'Extra photo'}</b></figcaption>
                      <div className="shot-tools">
                        <button className="danger" title="Delete" aria-label="Delete photo" onClick={() => removePhoto(p.id)}><Trash2 size={14} /></button>
                      </div>
                    </figure>
                  ))}
                  {shotCat !== COVER && (
                    <button className="shot empty extra" onClick={() => setCamFor({ category: shotCat, shot: null, tip: 'Take as many as you need' })}>
                      <Plus size={22} /><b>{shotCat === 'Other' ? 'Add photo' : 'Extra photo'}</b>
                      <span>{shotCat === 'Other' ? 'Damage close-ups or anything else worth showing' : `Anything else in ${shotCat.toLowerCase()}`}</span>
                    </button>
                  )}
                </div>
                <CameraCapture open={!!camFor} multi={!camFor?.shot && camFor?.category !== COVER} onClose={() => setCamFor(null)} onCapture={addShot}
                  title={camFor ? `${camFor.category} – ${camFor.shot || 'Extra photo'}` : ''} hint={camFor?.tip} />
              </>
            )}

            {cur.id === 'finish' && (
              <>
                <h3>Inspector comment & finish</h3>
                <Textarea label="Summary for the customer" rows={6} value={comment} onChange={(e) => { setComment(e.target.value); setDirty(true); }} placeholder="Overall condition, notable findings and your recommendation…" hint={`${comment.trim().length} characters`} />
                <div className={`finish-box ${missing.length ? '' : 'ok'}`}>
                  {missing.length ? (<><b><AlertCircle size={16} /> Before you can end the inspection</b><ul>{missing.map((m) => <li key={m}>{m}</li>)}</ul></>) : (<b><Check size={16} /> Everything is filled in – ready to submit.</b>)}
                </div>
              </>
            )}
          </div>

          <footer className="wizard-foot">
            <Button variant="ghost" icon={ArrowLeft} disabled={step === 0} onClick={() => goStep(step - 1)}>Previous</Button>
            {step < steps.length - 1 ? <Button onClick={() => goStep(step + 1)}>Next section <ArrowRight size={16} /></Button>
              : completed ? <Button icon={Save} onClick={saveEdits} disabled={!dirty}>Save changes</Button>
                : <Button icon={Flag} disabled={missing.length > 0} onClick={() => setFinishOpen(true)}>End inspection</Button>}
          </footer>
      </div>
      </div>

      <Modal open={finishOpen} onClose={() => setFinishOpen(false)} size="sm" title="Ready to submit?"
        footer={<><Button variant="ghost" onClick={() => setFinishOpen(false)}>Review again</Button><Button icon={Flag} onClick={() => { setFinishOpen(false); finish(); }}>End inspection</Button></>}>
        <div className="center"><ScoreRing score={totals.score} size={152} label="health score" /><p className="muted mt-s"><b className="verdict-word">{v.label}</b> – {v.text}</p><p className="muted small mt-s">The customer will be notified and the PDF report will be generated. You can still edit it later from History.</p></div>
      </Modal>
    </div>
  );
}
