// Sends the customer's consent request on WhatsApp. Two providers, the first one configured wins:
//   Meta WhatsApp Cloud API: WHATSAPP_TOKEN + WHATSAPP_PHONE_ID (+ WHATSAPP_TEMPLATE, an approved template with 3 body variables: name, car, link)
//   Twilio WhatsApp:         TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_WHATSAPP_FROM (e.g. whatsapp:+14155238886)
// Nothing configured = nothing is sent; the inspector is then shown the consent link to share by hand.
const { WHATSAPP_TOKEN, WHATSAPP_PHONE_ID, WHATSAPP_TEMPLATE, WHATSAPP_TEMPLATE_LANG, TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM } = process.env;

const provider = WHATSAPP_TOKEN && WHATSAPP_PHONE_ID ? 'meta' : TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN && TWILIO_WHATSAPP_FROM ? 'twilio' : null;
export const whatsappEnabled = Boolean(provider);

// "+971 50 123 4567" / "050 123 4567" -> "971501234567"
export function normalizePhone(raw) {
  const had = /^\s*\+/.test(String(raw ?? ''));
  let d = String(raw ?? '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) return d.slice(2);
  if (!had && d.startsWith('0')) return (process.env.DEFAULT_COUNTRY_CODE || '971') + d.slice(1);
  return d;
}

export const consentText = ({ name, car, link }) =>
  `Hello ${name}, this is Car InspectO. Our inspector has arrived to inspect your ${car}. Please read and accept the terms and conditions before we start: ${link}\nIf you do not agree, the inspection cannot go ahead.`;

// never throws; resolves { sent, reason }
export async function sendConsentWhatsApp({ phone, name, car, link }) {
  const to = normalizePhone(phone);
  if (!provider) return { sent: false, reason: 'not-configured' };
  if (to.length < 8) return { sent: false, reason: 'no-phone' };
  try {
    let res;
    if (provider === 'meta') {
      const body = WHATSAPP_TEMPLATE
        ? { messaging_product: 'whatsapp', to, type: 'template', template: { name: WHATSAPP_TEMPLATE, language: { code: WHATSAPP_TEMPLATE_LANG || 'en' }, components: [{ type: 'body', parameters: [name, car, link].map((text) => ({ type: 'text', text })) }] } }
        : { messaging_product: 'whatsapp', to, type: 'text', text: { body: consentText({ name, car, link }), preview_url: true } };
      res = await fetch(`https://graph.facebook.com/v20.0/${WHATSAPP_PHONE_ID}/messages`, { method: 'POST', headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    } else {
      const form = new URLSearchParams({ From: TWILIO_WHATSAPP_FROM, To: `whatsapp:+${to}`, Body: consentText({ name, car, link }) });
      res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`, { method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
    }
    if (!res.ok) { console.error(`WhatsApp provider error ${res.status}:`, (await res.text()).slice(0, 200)); return { sent: false, reason: 'provider-error' }; }
    return { sent: true };
  } catch (e) { console.error('WhatsApp send failed:', e.message); return { sent: false, reason: 'provider-error' }; }
}
