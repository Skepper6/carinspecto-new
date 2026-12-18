import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { Input } from '../ui/kit';
import { correctVin } from '../../lib/db';
import { useUI } from '../../context/UIContext';

// Admin fixes a VIN the customer typed wrongly. The change is recorded in the booking timeline.
export default function VinModal({ booking, onClose }) {
  const { guard } = useUI();
  const [vin, setVin] = useState('');
  useEffect(() => { setVin(booking?.car?.vin || ''); }, [booking?.id]); // eslint-disable-line
  const clean = vin.trim().toUpperCase();
  const valid = /^[A-Z0-9-]{5,17}$/.test(clean) && clean !== (booking?.car?.vin || '');
  const save = async () => { if (await guard(correctVin(booking.id, clean), `VIN updated on ${booking.id}.`)) onClose(); };
  return (
    <Modal open={!!booking} onClose={onClose} title="Correct VIN" subtitle={booking && `${booking.id} · customer entered ${booking.car?.vin || 'no VIN'}`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button icon={Check} disabled={!valid} onClick={save}>Save VIN</Button></>}>
      <Input label="VIN / chassis number" value={vin} onChange={(e) => setVin(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 17))} maxLength={17} autoCapitalize="characters"
        hint="5 to 17 letters or digits. The change is saved in the booking timeline with your name." />
    </Modal>
  );
}
