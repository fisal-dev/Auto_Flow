const { handle, HttpError } = require('../lib/http');
const razorpay = require('../lib/razorpay');
const { markPaid } = require('../lib/payments');

// Razorpay calls this even when the customer closes the page right after paying.
module.exports = handle(async (req, res) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !Buffer.isBuffer(req.body) || !razorpay.signed(req.body, req.headers['x-razorpay-signature'], secret)) {
    throw new HttpError(400, 'Invalid signature');
  }
  const event = JSON.parse(req.body);
  const payment = event.event === 'order.paid' && event.payload?.payment?.entity;
  if (payment && typeof payment.order_id === 'string') await markPaid({ orderId: payment.order_id }, payment.id);
  res.json({ received: true });
});
