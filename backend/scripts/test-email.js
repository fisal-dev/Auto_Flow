// Usage: npm run test:email            sends a test to EMAIL_FROM
//        npm run test:email -- a@b.c   sends it to another address
// Checks the Brevo key, the sender and the delivery, and says what to fix. The key is never printed.
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const { render } = require('../src/lib/email');

const key = process.env.BREVO_API_KEY;
const from = (process.env.EMAIL_FROM || '').trim();
const to = process.argv[2] || from;

const stop = (problem, ...fix) => {
  console.log(`\nPROBLEM: ${problem}`);
  for (const line of fix) console.log(`  ${line}`);
  process.exit(1);
};

async function brevo(route, body) {
  const res = await fetch(`https://api.brevo.com/v3${route}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  }).catch((err) => stop(`Could not reach Brevo (${err.cause?.code ?? err.message}).`, 'Check your internet connection.'));
  return { status: res.status, ok: res.ok, data: await res.json().catch(() => ({})) };
}

function explain({ status, data }) {
  const message = data.message ?? 'no reason given';
  if (/\bIP\b/i.test(message)) {
    stop(`Brevo is blocking this computer's IP address. It says: ${message}`,
      'Open https://app.brevo.com/security/authorised_ips and authorize the address in that message.',
      'Your home address can change and Render uses others, so if this keeps happening, turn off "Block unknown IP addresses" there.');
  }
  if (/not enabled/i.test(message)) {
    stop('This Brevo key is switched off.',
      'Open https://app.brevo.com/settings/keys/api, make a new key and put it in BREVO_API_KEY.',
      'If a new key says the same, the account itself is not active yet: ask Brevo support to activate transactional email.');
  }
  if (status === 401) stop(`Brevo does not accept the key. It says: ${message}`, 'Make a new API key in Brevo (SMTP & API, then API Keys) and put it in BREVO_API_KEY.');
  stop(`Brevo answered ${status}: ${message}`);
}

// A restricted key may send email without being allowed to read these pages, which is fine.
const notAllowed = ({ status, data }) => status === 403 || /permission|scope|forbidden/i.test(data.message ?? '');

async function main() {
  if (!key) stop('BREVO_API_KEY is missing in backend/.env.');
  if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(from)) stop('EMAIL_FROM must be one plain email address.');

  const account = await brevo('/account');
  if (!account.ok && !notAllowed(account)) explain(account);
  console.log('OK  Brevo accepts the key.');

  const senders = await brevo('/senders');
  const { data } = senders;
  const sender = (data.senders ?? []).find((s) => s.email.toLowerCase() === from.toLowerCase());
  if (!senders.ok) {
    console.log('--  This key may not list senders, so that check is skipped.');
  } else if (!sender?.active) {
    stop(`${from} is ${sender ? 'not verified yet' : 'not a sender'} in Brevo.`,
      'Open https://app.brevo.com/senders, add or verify this address, then run this again.',
      `Verified now: ${(data.senders ?? []).filter((s) => s.active).map((s) => s.email).join(', ') || 'none'}`);
  }
  if (senders.ok) console.log(`OK  ${from} is a verified sender.`);

  const sent = await brevo('/smtp/email', {
    sender: { name: 'AutoFlow', email: from },
    to: [{ email: to }],
    subject: 'AutoFlow test email',
    ...(({ text, html }) => ({ textContent: text, htmlContent: html }))(render({ title: 'Email works', lines: ['This is how emails from AutoFlow look.'], button: { label: 'Open AutoFlow', path: '/' } })),
  });
  if (!sent.ok) explain(sent);
  console.log(`OK  Brevo took the email for ${to}. Waiting for delivery.`);

  for (let i = 0; i < 12; i++) {
    await new Promise((done) => setTimeout(done, 5000));
    const { data: log } = await brevo(`/smtp/statistics/events?messageId=${encodeURIComponent(sent.data.messageId)}`);
    const events = log.events ?? [];
    const failed = events.find((e) => ['hardBounces', 'softBounces', 'blocked', 'invalid', 'error', 'deferred'].includes(e.event));
    if (events.some((e) => e.event === 'delivered')) {
      console.log('OK  Delivered. If you cannot see it, look in Spam and Promotions.');
      return;
    }
    if (failed) stop(`Brevo could not deliver it (${failed.event}): ${failed.reason ?? 'no reason given'}`);
  }
  console.log('Brevo has not reported delivery yet. Check https://app.brevo.com/transactional/email/logs in a few minutes.');
}
main();
