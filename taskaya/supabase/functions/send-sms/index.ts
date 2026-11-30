// Supabase "Send SMS" auth hook -> textbee (Android phone + SIM)
import { Webhook } from 'https://esm.sh/standardwebhooks@1.0.0';

const HOOK_SECRET = (Deno.env.get('SEND_SMS_HOOK_SECRETS') ?? '').replace('v1,whsec_', '');
const API_KEY = Deno.env.get('TEXTBEE_API_KEY') ?? '';
const DEVICE_ID = Deno.env.get('TEXTBEE_DEVICE_ID') ?? '';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const fail = (http_code: number, message: string) => json({ error: { http_code, message } }, http_code);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return fail(405, 'Method not allowed');
  if (!HOOK_SECRET || !API_KEY || !DEVICE_ID) {
    console.error('send-sms: missing env');
    return fail(500, 'SMS not configured');
  }

  const payload = await req.text();
  let data: { user?: { phone?: string }; sms?: { otp?: string } };
  try {
    data = new Webhook(HOOK_SECRET).verify(payload, Object.fromEntries(req.headers)) as typeof data;
  } catch {
    return fail(401, 'Invalid signature');
  }

  const raw = data.user?.phone ?? '';
  const otp = data.sms?.otp ?? '';
  if (!raw || !otp) return fail(400, 'Missing phone or otp');
  const phone = '+' + raw.replace(/^\+/, '');

  const res = await fetch(`https://api.textbee.dev/api/v1/gateway/devices/${DEVICE_ID}/send-sms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': API_KEY },
    body: JSON.stringify({ recipients: [phone], message: `كود TASKAYA: ${otp}\nYour TASKAYA code: ${otp}` }),
  });
  if (!res.ok) {
    console.error('send-sms: textbee', res.status, await res.text());
    return fail(502, 'Could not send SMS');
  }
  return json({});
});
