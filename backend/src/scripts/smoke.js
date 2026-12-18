// End-to-end API check against a RUNNING server (npm run dev) with the demo seed loaded:  npm run smoke
// Run with the same MARKET as the server (node --env-file=.env.india src/scripts/smoke.js for India).
import { market } from '../config/market.js';
import { priceFor } from '../config/constants.js';
const BASE = process.env.API || `http://localhost:${process.env.PORT || 5000}/api`;
const D = market.demo;
// Values that differ by market: a suspended demo customer, phone numbers, and where the test car and address are
const X = {
  uae: { suspended: 'mariam.al.ketbi@example.com', phone: '+971 50 111 2222', phone0: '+971 50 000 0000', reg: 'Dubai A 12345', city: 'Dubai', building: 'Villa 1', street: 'Al Wasl Road', area: 'Jumeirah' },
  in: { suspended: 'neha.patel@example.com', phone: '+91 98765 43210', phone0: '+91 98000 00000', reg: 'MH 02 AB 1234', city: 'Mumbai', building: 'Flat 1', street: 'Linking Road', area: 'Bandra' },
}[market.code];
let pass = 0; let failed = 0;
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log(`  ✓ ${name}`); } else { failed++; console.log(`  ✗ ${name} ${extra}`); } };

async function call(method, path, { token, body, raw, type } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';
  if (type) headers['Content-Type'] = type;
  const res = await fetch(BASE + path, { method, headers, body: raw ?? (body ? JSON.stringify(body) : undefined) });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = null; }
  return { status: res.status, json, text, headers: res.headers };
}
const login = async (email, password, role) => (await call('POST', '/auth/login', { body: { email, password, role } })).json?.token;
const section = (t) => console.log(`\n${t}`);

section('Health & public');
const h = await call('GET', '/health');
ok(h.status === 200 && h.json.db === 'connected', 'health reports db connected');
const pub = await call('GET', '/public');
ok(pub.json?.state?.plans?.length === 3 && pub.json.state.content.faqs.length >= 3, 'public data has plans + faqs');
ok(pub.json.state.bookings.length === 0, 'public data has no bookings');

section('Auth');
ok((await call('POST', '/auth/login', { body: { email: D.customer, password: 'wrong' } })).status === 401, 'wrong password -> 401');
ok((await call('POST', '/auth/login', { body: { email: D.customer, password: 'demo123', role: 'admin' } })).status === 403, 'wrong portal -> 403');
const omar = await login(D.customer, 'demo123', 'customer');
const khalid = await login(D.inspector, 'demo123', 'inspector');
const admin = await login('admin@carinspecto.com', 'admin123', 'admin');
ok(omar && khalid && admin, 'customer, inspector and admin can sign in');
ok((await call('GET', '/bootstrap')).status === 401, 'bootstrap without token -> 401');
ok((await call('GET', '/bootstrap', { token: 'garbage' })).status === 401, 'bootstrap with bad token -> 401');
const suspended = await call('POST', '/auth/login', { body: { email: X.suspended, password: 'demo123' } });
ok(suspended.status === 403, 'suspended customer cannot sign in', `(got ${suspended.status})`);

section('Scoped data');
const cs = (await call('GET', '/bootstrap', { token: omar })).json;
const myId = cs.user.id;
ok(cs.state.bookings.length > 0 && cs.state.bookings.every((b) => b.customerId === myId), `customer sees only own bookings (${cs.state.bookings.length})`);
ok(cs.state.users.every((u) => u.id === myId || u.role === 'inspector'), 'customer sees only self + inspectors');
ok(cs.state.tickets.every((t) => t.customerId === myId), 'customer sees only own tickets');
ok(cs.state.payments.every((p) => p.customerId === myId), 'customer sees only own payments');
const blob = JSON.stringify(cs);
ok(!blob.includes('passwordHash') && !blob.includes('demo123'), 'no password data in customer payload');
ok(cs.state.users.filter((u) => u.id !== myId).every((u) => !u.email), 'inspector emails are not exposed to customers');
const is = (await call('GET', '/bootstrap', { token: khalid })).json;
ok(is.state.bookings.every((b) => b.inspectorId === is.user.id), `inspector sees only own assignments (${is.state.bookings.length})`);
ok(is.state.tickets.length === 0 && is.state.payments.length === 0, 'inspector sees no tickets or payments');
const as = (await call('GET', '/bootstrap', { token: admin })).json;
ok(as.state.bookings.length === 78 && as.state.users.length === 18 && as.state.tickets.length === 9, 'admin sees everything');
ok(!JSON.stringify(as).includes('passwordHash'), 'no password hashes in admin payload');
const withInspection = as.state.bookings.filter((b) => ['completed', 'ongoing'].includes(b.status)).length;   // the seed gives every started or finished booking an inspection
ok(Object.keys(as.state.inspections).length === withInspection && !('undefined' in as.state.inspections), 'every inspection is keyed by its booking id (admin)');
ok(Object.entries(as.state.inspections).every(([k, i]) => k === i.bookingId), 'inspection map keys match booking ids');
ok(Object.keys(is.state.inspections).length > 0 && Object.keys(is.state.inspections).every((k) => is.state.bookings.some((b) => b.id === k)), 'inspector gets inspections for their own bookings');
ok(Object.keys(cs.state.inspections).length > 0 && Object.keys(cs.state.inspections).every((k) => cs.state.bookings.some((b) => b.id === k) && cs.state.inspections[k].status === 'completed'), 'customer gets only finished inspections of their bookings');
const anyInsp = Object.values(as.state.inspections).find((i) => i.status === 'completed');
ok(anyInsp && anyInsp.photos.length === 0 && anyInsp.photoCount > 0, 'lists carry photo counts, not photo data');

section('Permissions');
const otherBooking = as.state.bookings.find((b) => b.customerId !== myId && b.status === 'completed');
ok((await call('GET', `/inspections/${otherBooking.id}`, { token: omar })).status === 403, "customer cannot open someone else's report");
ok((await call('POST', `/bookings/${otherBooking.id}/cancel`, { token: omar })).status === 403, "customer cannot cancel someone else's booking");
ok((await call('POST', `/bookings/${as.state.bookings[0].id}/assign`, { token: omar, body: { inspectorId: is.user.id } })).status === 403, 'customer cannot assign inspectors');
ok((await call('PATCH', `/users/${as.state.users.find((u) => u.id !== myId && u.role === 'customer').id}`, { token: omar, body: { name: 'Hacked' } })).status === 403, "customer cannot edit another user");
ok((await call('PUT', '/content', { token: omar, body: { terms: 'x' } })).status === 403, 'customer cannot edit content');
ok((await call('PATCH', '/plans/basic', { token: khalid, body: { price: 1 } })).status === 403, 'inspector cannot change prices');
ok((await call('POST', '/bookings', { token: khalid, body: {} })).status === 403, 'inspector cannot create bookings');
ok((await call('GET', '/users', { token: admin })).status === 404, 'no user-list endpoint leaks');
const self = await call('PATCH', `/users/${myId}`, { token: omar, body: { role: 'admin', email: 'x@y.com', status: 'suspended', passwordHash: 'x', phone: X.phone } });
ok(self.status === 200 && self.json.users[0].role === 'customer' && self.json.users[0].email === D.customer && self.json.users[0].status === 'active' && self.json.users[0].phone === X.phone, 'self-edit ignores role/email/status, keeps allowed fields');

section('Booking lifecycle');
const car = { type: 'SUV', make: 'Toyota', model: 'Prado', year: 2020, fuel: 'Petrol', reg: X.reg, vin: 'WDB2304701F157232' };
const loc = { building: X.building, street: X.street, area: X.area, city: X.city, address: `${X.building}, ${X.street}, ${X.area}` };
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const bad = await call('POST', '/bookings', { token: omar, body: { car, location: loc, date: '2001-01-01', time: '10:00', purpose: 'Routine check-up', planId: 'standard', method: 'Cash on arrival', payStatus: 'pending' } });
ok(bad.status === 400, 'past date rejected');
ok((await call('POST', '/bookings', { token: omar, body: { car: { ...car, vin: 'SHORT123' }, location: loc, date: tomorrow, time: '10:00', purpose: 'x', planId: 'standard', method: 'Cash', payStatus: 'pending' } })).status === 400, 'VIN that is not 17 characters rejected');
const { vin: _v, ...carNoVin } = car;
ok((await call('POST', '/bookings', { token: omar, body: { car: carNoVin, location: loc, date: tomorrow, time: '10:00', purpose: 'x', planId: 'standard', method: 'Cash', payStatus: 'pending' } })).status === 400, 'booking without a VIN rejected');
ok((await call('POST', '/bookings', { token: omar, body: { car, location: loc, date: tomorrow, time: '10:00', purpose: 'x', planId: 'nope', method: 'Cash', payStatus: 'pending' } })).status === 400, 'unknown plan rejected');
ok((await call('POST', '/bookings', { token: omar, body: { car, location: loc, date: tomorrow, time: '10:00', purpose: 'x', planId: 'standard', promo: 'FAKE', method: 'Cash', payStatus: 'pending' } })).status === 400, 'invalid promo rejected');
const created = await call('POST', '/bookings', { token: omar, body: { car, location: loc, date: tomorrow, time: '11:00', purpose: 'Pre-purchase check', planId: 'standard', promo: 'FIRST10', method: 'Cash on arrival', payStatus: 'pending', price: 1 } });
const bk = created.json?.bookings?.[0];
ok(created.status === 201 && /^CI-\d+$/.test(bk?.id), `booking created (${bk?.id})`);
const std = priceFor(pub.json.state.plans.find((p) => p.id === 'standard').price, 0.1);   // 10% off, then the booking fee, then tax
ok(bk.pricing.total === std.total && bk.pricing.discount === std.discount && bk.pricing.vat === std.vat, 'server computed pricing (client cannot set it)', JSON.stringify(bk.pricing));
ok(bk.status === 'pending' && bk.payment.status === 'pending' && bk.inspectorId === null, 'cash booking starts pending/unassigned');
ok(created.json.payments[0].amount === std.total, 'payment record created');
const adm1 = (await call('GET', '/bootstrap', { token: admin })).json;
ok(adm1.state.notifications.some((n) => n.title === 'New booking' && n.body.includes(bk.id)), 'admin was notified of the new booking');

ok((await call('POST', `/bookings/${bk.id}/assign`, { token: admin, body: { inspectorId: is.user.id } })).json?.bookings?.[0]?.status === 'assigned', 'admin assigns inspector -> assigned');
const inspNotes = (await call('GET', '/bootstrap', { token: khalid })).json;
ok(inspNotes.state.notifications.some((n) => n.title === 'New inspection assigned' && n.body.includes(bk.id)), 'inspector notified of assignment');
ok(inspNotes.state.users.some((u) => u.id === myId && u.phone), 'inspector can see the customer contact for the job');
const resch = await call('POST', `/bookings/${bk.id}/reschedule`, { token: omar, body: { date: tomorrow, time: '14:00' } });
ok(resch.json?.bookings?.[0]?.time === '14:00', 'customer reschedules');
ok((await call('POST', `/inspections/${bk.id}/start`, { token: omar })).status === 403, 'customer cannot start an inspection');
const otherInsp = as.state.users.find((u) => u.role === 'inspector' && u.id !== is.user.id && u.status === 'active');
const otherTok = await login(otherInsp.email, 'demo123', 'inspector');
ok((await call('POST', `/inspections/${bk.id}/start`, { token: otherTok })).status === 403, 'a different inspector cannot start it');
// the consent gate is off by default (CONSENT_REQUIRED=true turns it on); its checks only run when the server has it on
const consentOn = (await call('GET', `/inspections/${bk.id}/consent`, { token: khalid })).json?.required === true;
if (consentOn) {
ok((await call('POST', `/inspections/${bk.id}/start`, { token: khalid })).status === 403, 'cannot start before the customer agrees to the terms');
ok((await call('POST', `/inspections/${bk.id}/consent/request`, { token: otherTok })).status === 403, 'a different inspector cannot send the consent request');
const cr1 = await call('POST', `/inspections/${bk.id}/consent/request`, { token: khalid });
ok(cr1.status === 200 && cr1.json.link && !JSON.stringify(cr1.json.bookings).includes(cr1.json.link.split('/').pop()), 'tapping Start sends the consent request (link only returned when WhatsApp is not configured; token never in booking JSON)');
const tok1 = cr1.json.link.split('/').pop();
ok((await call('GET', `/consent/${tok1}`)).json?.status === 'pending', 'customer opens the consent link: pending');
ok((await call('POST', `/consent/${tok1}`, { body: { decision: 'decline' } })).json?.status === 'declined', 'customer declines');
ok((await call('POST', `/inspections/${bk.id}/start`, { token: khalid })).status === 403, 'declined consent: the inspection cannot start');
ok((await call('POST', `/consent/${tok1}`, { body: { decision: 'agree' } })).json?.status === 'declined', 'the first answer stands');
const cr2 = await call('POST', `/inspections/${bk.id}/consent/request`, { token: khalid });
const tok2 = cr2.json.link.split('/').pop();
ok((await call('GET', `/consent/${tok1}`)).status === 404, 'a newer request invalidates the old link');
ok((await call('POST', `/consent/${tok2}`, { body: { decision: 'agree' } })).json?.status === 'agreed', 'customer agrees');
}
else ok(true, 'consent gate is off (CONSENT_REQUIRED not true) – inspection starts directly');
const started = await call('POST', `/inspections/${bk.id}/start`, { token: khalid });
ok(started.json?.bookings?.[0]?.status === 'ongoing', 'assigned inspector starts -> ongoing');
ok((await call('POST', `/bookings/${bk.id}/reschedule`, { token: omar, body: { date: tomorrow, time: '15:30' } })).status === 409, 'cannot reschedule once ongoing');
ok((await call('POST', `/bookings/${bk.id}/cancel`, { token: omar })).status === 409, 'customer cannot cancel once ongoing');
const photo = (category, i) => ({ id: `ph${i}`, category, src: 'data:image/jpeg;base64,/9j/AAAA', plateChecked: true });
ok((await call('PUT', `/inspections/${bk.id}`, { token: khalid, body: { data: { summary: { vin: { v: 'WDB123' } } }, photos: [photo('Exterior', 1)], comment: 'draft' } })).status === 200, 'inspector saves a draft');
ok((await call('POST', `/inspections/${bk.id}/complete`, { token: khalid })).status === 400, 'cannot complete without cover photo + 3 photos');
ok((await call('GET', `/inspections/${bk.id}`, { token: omar })).status === 403, 'customer cannot see an unfinished report');
await call('PUT', `/inspections/${bk.id}`, { token: khalid, body: { photos: [photo('Cover', 1), photo('Exterior', 2), photo('Interior', 3)], comment: 'Good overall condition.' } });
const done = await call('POST', `/inspections/${bk.id}/complete`, { token: khalid });
ok(done.json?.bookings?.[0]?.status === 'completed' && done.json.inspections[0].status === 'completed', 'inspector completes -> completed');
const full = await call('GET', `/inspections/${bk.id}`, { token: omar });
ok(full.status === 200 && full.json.inspection.photos.length === 3 && full.json.inspection.data.summary.vin.v === 'WDB123', 'customer opens the full finished report with photos');
const cs2 = (await call('GET', '/bootstrap', { token: omar })).json;
ok(cs2.state.notifications.some((n) => n.title === 'Inspection report ready' && n.body.includes(bk.id)), 'customer notified the report is ready');
ok((await call('POST', `/bookings/${bk.id}/rate`, { token: omar, body: { rating: 9 } })).status === 400, 'rating must be 1-5');
ok((await call('POST', `/bookings/${bk.id}/rate`, { token: omar, body: { rating: 5 } })).json?.bookings?.[0]?.rating === 5, 'customer rates a completed inspection');

section('Cancel & refund');
const paidBk = (await call('POST', '/bookings', { token: omar, body: { car, location: loc, date: tomorrow, time: '09:30', purpose: 'Routine check-up', planId: 'basic', method: 'Visa •••• 4242', payStatus: 'paid' } })).json.bookings[0];
ok(paidBk.payment.status === 'paid', 'demo card booking recorded as paid (no Stripe key on server)');
const cancelled = await call('POST', `/bookings/${paidBk.id}/cancel`, { token: omar });
ok(cancelled.json?.bookings?.[0]?.status === 'cancelled' && cancelled.json.bookings[0].payment.status === 'refunded' && cancelled.json.payments[0].status === 'refunded', 'cancelling a paid booking refunds it');
ok((await call('POST', `/bookings/${paidBk.id}/cancel`, { token: omar })).status === 409, 'cannot cancel twice');

section('Support tickets & files');
ok((await call('POST', '/files', { token: omar, raw: 'hello', type: 'text/html' })).status === 400, 'html upload rejected');
const up = await call('POST', '/files', { token: omar, raw: Buffer.from('%PDF-1.4 test'), type: 'application/pdf' });
ok(up.status === 201 && up.json.id, 'customer uploads a PDF');
ok((await call('GET', `/files/${up.json.id}`, { token: omar })).status === 200, 'owner downloads it');
ok((await call('GET', `/files/${up.json.id}`, { token: khalid })).status === 403, 'unrelated inspector cannot download it');
ok((await call('GET', `/files/${up.json.id}`, { token: admin })).status === 200, 'admin can download it');
ok((await call('POST', '/tickets', { token: omar, body: { subject: 'Hi', category: 'Booking', message: 'short' } })).status === 400, 'ticket validation works');
const tk = (await call('POST', '/tickets', { token: omar, body: { subject: 'Need a VAT invoice', category: 'Payments', priority: 'medium', message: 'Please send me a VAT invoice.', bookingId: bk.id, attachments: [{ id: up.json.id, name: 'a.pdf', size: 13, type: 'application/pdf' }] } })).json?.tickets?.[0];
ok(/^T-\d+$/.test(tk?.id) && tk.status === 'open' && tk.messages[0].attachments.length === 1, `ticket created (${tk?.id})`);
ok((await call('POST', '/tickets', { token: omar, body: { subject: 'Steal a file', category: 'Other', message: 'Using an id that is not mine.', attachments: [{ id: '64b000000000000000000000', name: 'x.pdf', size: 1 }] } })).status === 400, "cannot attach someone else's file");
ok((await call('POST', '/tickets', { token: omar, body: { subject: 'Other booking', category: 'Booking', message: 'This is not my booking really.', bookingId: otherBooking.id } })).status === 400, "cannot link someone else's booking");
ok((await call('POST', `/tickets/${tk.id}/status`, { token: omar, body: { status: 'resolved' } })).status === 403, 'customer cannot change ticket status');
const rep = await call('POST', `/tickets/${tk.id}/reply`, { token: admin, body: { text: 'Invoice sent to your email.' } });
ok(rep.json?.tickets?.[0]?.status === 'in_progress' && rep.json.tickets[0].messages.length === 2, 'admin reply moves ticket to in_progress');
ok((await call('POST', `/tickets/${tk.id}/reply`, { token: khalid, body: { text: 'let me in' } })).status === 403, 'inspector cannot reply to tickets');
const seen = await call('POST', `/tickets/${tk.id}/seen`, { token: omar });
ok(!!seen.json?.tickets?.[0]?.seen?.customer, 'customer marks the reply as seen');
ok((await call('POST', `/tickets/${tk.id}/status`, { token: admin, body: { status: 'resolved' } })).json?.tickets?.[0]?.status === 'resolved', 'admin resolves the ticket');
const cs3 = (await call('GET', '/bootstrap', { token: omar })).json;
ok(cs3.state.notifications.some((n) => n.title === 'Support replied'), 'customer notified of the reply');

section('Admin: users, content, plans');
ok((await call('POST', '/users', { token: admin, body: { name: 'Dup', email: D.inspector, city: X.city, pw: 'secret12' } })).status === 409, 'duplicate inspector email rejected');
const email = `smoke${Date.now()}@carinspecto.com`;
const ni = await call('POST', '/users', { token: admin, body: { name: 'Smoke Tester', email, city: X.city, specialization: 'Test', pw: 'secret12', phone: X.phone0 } });
ok(ni.status === 201 && ni.json.users[0].role === 'inspector', 'admin creates an inspector');
ok(!!(await login(email, 'secret12', 'inspector')), 'new inspector can sign in with the temp password');
ok((await call('PATCH', `/users/${ni.json.users[0].id}`, { token: admin, body: { status: 'suspended' } })).json?.users?.[0]?.status === 'suspended', 'admin suspends the inspector');
ok(!(await login(email, 'secret12', 'inspector')), 'suspended inspector can no longer sign in');
ok((await call('DELETE', `/users/${ni.json.users[0].id}`, { token: admin })).status === 200, 'admin deletes the inspector');
ok((await call('DELETE', `/users/${as.state.users.find((u) => u.role === 'admin').id}`, { token: admin })).status === 403, 'admin accounts cannot be deleted');
ok((await call('PUT', '/content', { token: admin, body: { terms: 'New terms of service text.' } })).json?.content?.terms === 'New terms of service text.', 'admin edits terms');
ok((await call('PATCH', '/plans/basic', { token: admin, body: { price: 5 } })).status === 400, 'plan price below minimum rejected');
const basicPrice = pub.json.state.plans.find((p) => p.id === 'basic').price;
const pp = await call('PATCH', '/plans/basic', { token: admin, body: { price: basicPrice + 10 } });
ok(pp.json?.plans?.[0]?.price === basicPrice + 10, 'admin changes a plan price');
await call('PATCH', '/plans/basic', { token: admin, body: { price: basicPrice } });
const after = await call('POST', '/bookings', { token: omar, body: { car, location: loc, date: tomorrow, time: '09:30', purpose: 'Routine check-up', planId: 'basic', method: 'Cash', payStatus: 'pending' } });
ok(after.json?.bookings?.[0]?.pricing?.plan === basicPrice, 'new bookings use the current plan price');

section('Duplicate emails');
const newInsp = (email) => ({ token: admin, body: { name: 'Dup Tester', email, city: loc.city, pw: 'goodpass1' } });
ok((await call('POST', '/users', newInsp(D.inspector.toUpperCase()))).status === 409, 'adding an inspector with an existing email (any letter case) is refused');
const dupMail = `dup${Date.now()}@example.com`;
const both = await Promise.all([call('POST', '/users', newInsp(dupMail)), call('POST', '/users', newInsp(dupMail))]);
ok(both.map((r) => r.status).sort().join() === '201,409', 'two simultaneous requests with the same email create only one account');

section('Change tracking');
const r1 = (await call('GET', '/rev')).json.rev;
await call('POST', '/notifications/read', { token: omar });
const r2 = (await call('GET', '/rev')).json.rev;
await call('POST', `/tickets/${tk.id}/reply`, { token: omar, body: { text: 'Thank you!' } });
const r3 = (await call('GET', '/rev')).json.rev;
ok(r3 > r2 && r2 >= r1, 'revision moves on every change');
const again = await call('POST', '/notifications/read', { token: omar });
ok(again.json.rev === (await call('GET', '/rev')).json.rev, 'no-op writes do not bump the revision');

section('Accounts: signup, passwords, sessions');
const nu = `acct${Date.now()}@example.com`;
const su = { name: 'Acct Tester', email: nu, password: 'goodpass1', phone: '', acceptTerms: true };
ok((await call('POST', '/auth/signup', { body: { ...su, acceptTerms: false } })).status === 400, 'signup requires accepting the terms');
ok((await call('POST', '/auth/signup', { body: { ...su, acceptTerms: undefined } })).status === 400, 'signup without the consent flag is rejected');
ok((await call('POST', '/auth/signup', { body: { ...su, password: 'short' } })).status === 400, 'signup password must be 8+ characters');
const created2 = await call('POST', '/auth/signup', { body: su });
ok(created2.status === 201 && created2.json.user.emailVerified === false && created2.json.token, 'signup creates an unverified customer and signs in');
ok(!JSON.stringify(created2.json).match(/resetToken|verifyToken|passwordHash|passwordChangedAt/), 'no token or hash fields in the user payload');
const t1 = created2.json.token;
ok((await call('POST', '/auth/change-password', { token: t1, body: { currentPassword: 'wrongpass', newPassword: 'another-pass1' } })).status === 400, 'change password needs the right current password');
ok((await call('POST', '/auth/change-password', { token: t1, body: { currentPassword: 'goodpass1', newPassword: 'goodpass1' } })).status === 400, 'new password must differ from the current one');
ok((await call('POST', '/auth/change-password', { token: t1, body: { currentPassword: 'goodpass1', newPassword: 'short' } })).status === 400, 'new password must be 8+ characters');
await new Promise((r) => setTimeout(r, 1100));
const ch = await call('POST', '/auth/change-password', { token: t1, body: { currentPassword: 'goodpass1', newPassword: 'another-pass1' } });
ok(ch.status === 200 && ch.json.token, 'password changed, a fresh session token is returned');
ok((await call('GET', '/auth/me', { token: t1 })).status === 401, 'the old session token stops working');
ok((await call('GET', '/auth/me', { token: ch.json.token })).status === 200, 'the new session token works');
ok((await call('POST', '/auth/login', { body: { email: nu, password: 'goodpass1' } })).status === 401, 'old password no longer signs in');
ok((await call('POST', '/auth/login', { body: { email: nu, password: 'another-pass1' } })).status === 200, 'new password signs in');
const fp = await call('POST', '/auth/forgot-password', { body: { email: nu } });
const fp2 = await call('POST', '/auth/forgot-password', { body: { email: 'nobody-here@example.com' } });
ok(fp.status === 200 && fp2.status === 200 && JSON.stringify(fp.json).replace(/"rev":\d+/, '') === JSON.stringify(fp2.json).replace(/"rev":\d+/, ''), 'forgot password answers identically for known and unknown emails');
ok((await call('POST', '/auth/reset-password', { body: { token: 'a'.repeat(64), password: 'brand-new-pass1' } })).status === 400, 'reset with a made-up token is rejected');
ok((await call('POST', '/auth/verify-email', { body: { token: 'b'.repeat(64) } })).status === 400, 'verify with a made-up token is rejected');
ok((await call('POST', '/auth/resend-verification', { token: ch.json.token })).json?.ok === true, 'resend verification works for an unverified account');
ok((await call('POST', '/auth/resend-verification', { token: omar })).json?.alreadyVerified === true, 'verified accounts are told they are already verified');
ok((await call('POST', '/payments/webhook', { body: { type: 'charge.refunded' } })).status === 503, 'stripe webhook is closed until a secret is configured');
const wh = await fetch(BASE + '/payments/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'stripe-signature': 't=1,v1=bad' }, body: '{}' });
ok(wh.status === 503 || wh.status === 400, 'stripe webhook never accepts unsigned events');
ok((await call('POST', '/payments/razorpay-webhook', { body: { event: 'refund.processed' } })).status === 503, 'razorpay webhook is closed until a secret is configured');
const otherProvider = market.paymentProvider === 'razorpay' ? '/payments/create-intent' : '/payments/create-order';
ok((await call('POST', otherProvider, { token: omar, body: { amount: 100 } })).status === 404, "the other market's payment endpoint is not available");

section('Error handling');
ok((await call('GET', '/nope')).status === 404, 'unknown route -> JSON 404');
ok((await call('POST', '/auth/login', { raw: '{bad json', type: 'application/json' })).status === 400, 'malformed JSON -> 400');
ok((await call('GET', '/inspections/CI-9999', { token: admin })).status === 404, 'missing booking -> 404');

console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
