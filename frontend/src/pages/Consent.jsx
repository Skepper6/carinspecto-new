import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, X, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import { useDB } from '../lib/db';
import { Logo } from '../components/ui/kit';
import Button from '../components/ui/Button';
import { COMPANY } from '../lib/constants';
import { market } from '../lib/market';
import LegalText from '../components/LegalText';

const DEFAULT_POINTS = (name) => [
  'The inspector will examine the vehicle, operate its systems and drive it for a short road test. Some checks need the bonnet, boot and doors opened and the vehicle lifted or the underbody viewed.',
  'Photos of the vehicle will be taken and kept with your report.',
  `${name} gives an independent evaluation of the vehicle's condition at the time of inspection. It does not guarantee the vehicle's future condition.`,
  'Any existing marks, damage or faults are recorded in the report. Any claim about damage said to have happened during the inspection must be raised with us the same day and will be checked against these photos and records.',
];

// Public page opened from the WhatsApp message: the customer reads the terms and agrees or declines. The answer is saved on the booking.
export default function Consent() {
  const { token } = useParams();
  const terms = useDB((s) => s.content.terms);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ticked, setTicked] = useState(false);

  useEffect(() => { api('GET', `/consent/${token}`).then(setInfo).catch((e) => setError(e.message)); }, [token]);
  const answer = async (decision) => {
    setBusy(true);
    try { const r = await api('POST', `/consent/${token}`, { decision }); setInfo((i) => ({ ...i, status: r.status })); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const done = info && ['agreed', 'declined'].includes(info.status);
  return (
    <div className="legal consent-page">
      <header className="legal-bar"><span className="logo-chip"><Logo height={50} /></span></header>
      <main className="legal-body">
        {error && !info && <><h1>Link not available</h1><p className="muted">{error}</p></>}
        {info && (
          <>
            <h1>Inspection terms</h1>
            <p>Our inspector{info.inspector ? ` ${info.inspector}` : ''} is ready to inspect your <b>{info.car}</b>{info.reg ? ` (${info.reg})` : ''}. Please read the terms below. The inspection starts once you agree.</p>

            {info.status === 'agreed' && <div className="consent-result ok"><Check size={20} /> Thank you – you agreed. The inspector can start now.</div>}
            {info.status === 'declined' && <div className="consent-result bad"><X size={20} /> You declined, so the inspection will not go ahead.</div>}
            {info.status === 'expired' && <div className="consent-result bad"><X size={20} /> This link has expired. Ask the inspector to send a new one.</div>}

            <section className="consent-terms" aria-label="Terms">
              <h3><ShieldCheck size={18} /> What you are agreeing to</h3>
              <ul>
                {(market.consentPoints || DEFAULT_POINTS(COMPANY.name)).map((t, i) => <li key={i}>{t}</li>)}
              </ul>
              {terms?.trim() && <details><summary>Full Terms &amp; Conditions</summary><div className="legal-body-inline"><LegalText text={terms} /></div></details>}
              <p className="small muted"><Link to="/terms" target="_blank">Open the full Terms &amp; Conditions</Link> · <Link to="/privacy" target="_blank">Privacy Policy</Link></p>
            </section>

            {info.status === 'pending' && (
              <>
                <label className="check consent"><input type="checkbox" checked={ticked} onChange={(e) => setTicked(e.target.checked)} /><span>I have read and I agree to the terms and conditions.</span></label>
                {error && <p className="field-error">{error}</p>}
                <div className="consent-actions">
                  <Button icon={Check} disabled={!ticked} loading={busy} onClick={() => answer('agree')}>I agree – start the inspection</Button>
                  <Button variant="outline" icon={X} disabled={busy} onClick={() => answer('decline')}>I do not agree</Button>
                </div>
              </>
            )}
          </>
        )}
        {!info && !error && <p className="muted">Loading…</p>}
        {done && <p className="muted small">You can close this page.</p>}
      </main>
    </div>
  );
}
