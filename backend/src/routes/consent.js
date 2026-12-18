// Public page behind the WhatsApp link: the customer reads the terms and agrees or declines. No login – the random token is the proof.
import { Router } from 'express';
import { z } from 'zod';
import { Booking, User } from '../models/index.js';
import { fail, notify, notifyAdmins, send } from '../services/helpers.js';
import { parse } from './auth.js';

const router = Router();
const now = () => new Date();
const TTL_MS = 24 * 3600 * 1000;

async function byToken(token) {
  if (!/^[a-f0-9]{48}$/.test(token)) fail(404, 'This link is not valid.');
  const b = (await Booking.findOne({ consentToken: token })) ?? fail(404, 'This link is not valid or has been replaced by a newer one.');
  if (b.status === 'cancelled') fail(410, 'This booking was cancelled.');
  return b;
}
const expired = (b) => b.consent?.status === 'pending' && now() - new Date(b.consent.sentAt) > TTL_MS;

router.get('/:token', async (req, res) => {
  const b = await byToken(req.params.token);
  const inspector = b.inspector ? await User.findById(b.inspector).select('name').lean() : null;
  res.json({
    booking: b.code, car: `${b.car?.make ?? ''} ${b.car?.model ?? ''} ${b.car?.year ?? ''}`.trim(), reg: b.car?.reg ?? '',
    date: b.date, inspector: inspector?.name ?? '', status: expired(b) ? 'expired' : b.consent?.status ?? 'none',
  });
});

router.post('/:token', async (req, res) => {
  const { decision } = parse(z.object({ decision: z.enum(['agree', 'decline']) }), req.body);
  const b = await byToken(req.params.token);
  if (expired(b)) fail(410, 'This link has expired. Ask the inspector to send a new one.');
  if (b.consent?.status !== 'pending') return res.json({ status: b.consent?.status ?? 'none' });   // already answered: the first answer stands
  const agreed = decision === 'agree';
  b.consent = { ...b.consent, status: agreed ? 'agreed' : 'declined', respondedAt: now(), ip: req.ip, userAgent: String(req.get('user-agent') ?? '').slice(0, 200) };
  b.markModified('consent');
  b.timeline.push({ at: now(), label: agreed ? 'Customer accepted the terms – inspection can start' : 'Customer declined the terms – inspection cannot go ahead', by: 'Customer' });
  await b.save();
  if (b.inspector) await notify(b.inspector, agreed ? 'Customer agreed' : 'Customer declined', agreed ? `${b.code}: you can start the inspection.` : `${b.code}: the customer declined the terms, so the inspection cannot go ahead.`, `/inspector/inspect/${b.code}`);
  if (!agreed) await notifyAdmins('Customer declined inspection terms', b.code, '/admin/bookings');
  await send(res, { status: b.consent.status });
});

export default router;
