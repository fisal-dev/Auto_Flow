const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const log = require('./log');
const { PICTURES } = require('./email');

const IMAGES = Object.fromEntries(
  ['email-logo', 'email-ind'].map((name) => [name, fs.readFileSync(path.join(__dirname, 'email-images', `${name}.png`)).toString('base64')]),
);

// Puts the pictures inside the email, so they show without being loaded from anywhere.
function pack(html = '') {
  const images = {};
  let packed = html;
  for (const [name, data] of Object.entries(IMAGES)) {
    const address = `${PICTURES}/${name}.png`;
    if (!packed.includes(address)) continue;
    packed = packed.replaceAll(address, `cid:${name}`);
    images[name] = data;
  }
  return { html: packed, images };
}

async function send({ to, subject, text, html }) {
  // Your own Gmail, through scripts/gmail-sender.gs. Render's free plan blocks SMTP, and Brevo rewrites every link and picture.
  if (process.env.GMAIL_SCRIPT_URL) {
    const res = await fetch(process.env.GMAIL_SCRIPT_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secret: process.env.GMAIL_SCRIPT_SECRET, to, subject, text, ...pack(html) }),
      signal: AbortSignal.timeout(25_000),
    });
    // Google answers with a web page instead of JSON when the script is not shared with "Anyone".
    const answer = await res.json().catch(() => null);
    if (!answer?.ok) throw new Error(`Gmail script answered ${res.status}: ${answer?.error ?? 'not JSON, check that access is set to Anyone'}`);
    return;
  }
  if (process.env.BREVO_API_KEY) {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({
        sender: { name: 'AutoFlow', email: process.env.EMAIL_FROM },
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      // Brevo says why, for example an unknown IP address or a sender that is not verified.
      const reason = await res.json().catch(() => null);
      throw new Error(`Brevo answered ${res.status}: ${reason?.message ?? 'no reason given'}`);
    }
    return;
  }
  if (process.env.EMAIL_HOST) {
    const port = Number(process.env.EMAIL_PORT) || 587;
    await nodemailer
      .createTransport({
        host: process.env.EMAIL_HOST,
        port,
        secure: port === 465,
        auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
        connectionTimeout: 10_000,
      })
      .sendMail({ from: process.env.EMAIL_FROM, to, subject, text, html });
    return;
  }
  throw new Error('Email is not configured');
}

// Never throws: a failed email is logged, and the caller learns only whether it went out.
const mail = {
  send,
  async trySend(message) {
    try {
      await mail.send(message);
      return true;
    } catch (err) {
      log('error', 'email failed', { error: err.message });
      return false;
    }
  },
};

module.exports = mail;
