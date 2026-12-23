const crypto = require('crypto');
const { HttpError } = require('./http');
const log = require('./log');

// This is a demo site, so only test keys are accepted: a live key would take real money.
function keys() {
  const id = process.env.RAZORPAY_KEY_ID || '';
  const secret = process.env.RAZORPAY_KEY_SECRET || '';
  if (!id.startsWith('rzp_test_') || !secret) throw new HttpError(503, 'Online payment is not set up. Pay at the garage.');
  return { id, secret };
}

async function api(path, body) {
  const { id, secret } = keys();
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`, 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    log('error', 'razorpay request failed', { path, status: res.status });
    throw new HttpError(502, 'The payment service isn’t answering. Wait a minute and try again, or pay at the garage.');
  }
  return res.json();
}

function signed(payload, signature, secret) {
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  const given = Buffer.from(String(signature));
  return given.length === expected.length && crypto.timingSafeEqual(given, Buffer.from(expected));
}

module.exports = { keys, api, signed };
