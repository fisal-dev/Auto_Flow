const nodemailer = require('nodemailer');
const log = require('./log');

async function send({ to, subject, text, html }) {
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
