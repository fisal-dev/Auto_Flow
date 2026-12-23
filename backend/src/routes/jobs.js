const express = require('express');
const rateLimit = require('express-rate-limit');
const Job = require('../models/job');
const Vehicle = require('../models/vehicle');
const { handle, HttpError } = require('../lib/http');
const v = require('../lib/validate');
const demo = require('../lib/demo');
const Garage = require('../models/garage');
const Staff = require('../models/staff');
const { requireUser } = require('../lib/auth');
const booking = require('../lib/booking');
const notify = require('../lib/notify');
const extras = require('../lib/extras');
const { total } = require('../lib/timeline');
const razorpay = require('../lib/razorpay');
const { markPaid } = require('../lib/payments');

// A customer's own bookings.
const router = express.Router();
router.use(requireUser);

router.get('/', handle(async (req, res) => {
  const jobs = await Job.find({ customerId: req.user._id })
    .sort({ createdAt: -1 })
    .limit(100)
    .populate('garageId', 'name area phone')
    .populate('vehicleId', 'plate type make model');
  res.json({ jobs: jobs.map(booking.forCustomer) });
}));

// Each booking emails the garage, so one person can't flood it.
const bookingLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user.id,
  skip: (req) => req.user.demo,
  message: { message: 'That’s a lot of bookings in one hour. Wait an hour, then try again.' },
});

router.post('/', bookingLimit, handle(async (req, res) => {
  const data = v.pick(req.body, { garageId: v.objectId, vehicleId: v.objectId, serviceIds: v.ids, scheduledFor: v.futureDate });
  const vehicle = await Vehicle.findOne({ _id: data.vehicleId, ownerId: req.user._id });
  if (!vehicle) throw new HttpError(404, 'We couldn’t find this vehicle. Add it again in Account.');
  // Demo visitors stay in the demo garages. Real customers stay out of them: every demo visitor can see that desk.
  const demoGarage = Boolean(await Garage.exists({ _id: data.garageId, demo: true }));
  if (req.user.demo && !demoGarage) throw demo.forbidden();
  if (!req.user.demo && demoGarage) throw new HttpError(403, 'This garage is part of the demo and can’t take real bookings');
  if (!req.user.demo && !req.user.phone) throw new HttpError(400, 'Add your phone number first, so the garage can reach you');
  const job = await booking.create({ ...data, vehicle, customerId: req.user._id });
  notify.booked(job._id);
  res.status(201).json({ job: { id: job.id, status: job.status, service: job.service, pricePaise: job.pricePaise } });
}));

router.post('/:jobId/cancel', handle(async (req, res) => {
  const mine = { _id: v.id(req.params.jobId), customerId: req.user._id };
  res.json({ status: await booking.move(mine, 'cancel', 'customer') });
}));

const mineOf = (req) => ({ _id: v.id(req.params.jobId), customerId: req.user._id });

router.get('/:jobId/extras/:extraId/photo', handle(async (req, res) => {
  res.json({ photo: await extras.picture(mineOf(req), req.params.extraId) });
}));

router.post('/:jobId/extras/:extraId/:answer(approve|decline)', handle(async (req, res) => {
  res.json({ status: await extras.answer(mineOf(req), req.params.extraId, req.params.answer) });
}));

router.post('/:jobId/rate', handle(async (req, res) => {
  const { stars } = v.pick(req.body, { stars: v.oneOf([1, 2, 3, 4, 5]) });
  const job = await Job.findOne(mineOf(req));
  if (!job) throw new HttpError(404, 'We couldn’t find this job. Refresh the page and try again.');
  if (await Staff.exists({ garageId: job.garageId, userId: req.user._id })) throw new HttpError(403, 'You can’t rate a garage you work at');
  // Paid and not yet rated are checked in the same step as the write, so a visit counts once.
  const result = await Job.updateOne({ ...mineOf(req), status: 'paid', rating: null }, { rating: stars });
  if (result.modifiedCount !== 1) throw new HttpError(409, job.status === 'paid' ? 'You already rated this visit' : 'You can rate a visit after paying');
  res.json({ rating: stars });
}));

const awaitingPayment = async (req) => {
  const job = await Job.findOne({ _id: v.id(req.params.jobId), customerId: req.user._id });
  if (!job) throw new HttpError(404, 'We couldn’t find this job. Refresh the page and try again.');
  if (job.status !== 'done') throw new HttpError(409, 'This job is not waiting for payment');
  return job;
};

router.post('/:jobId/pay', handle(async (req, res) => {
  const job = await awaitingPayment(req);
  const { id: key } = razorpay.keys();
  if (!job.orderId) {
    // The amount comes from the stored job, never from the browser.
    const order = await razorpay.api('/orders', { amount: total(job), currency: 'INR', receipt: job.id });
    // If two tabs raced, the first order saved wins and both use it.
    await Job.updateOne({ _id: job._id, orderId: null }, { orderId: order.id });
  }
  const { orderId } = await Job.findById(job._id);
  res.json({ key, orderId, amount: total(job), currency: 'INR' });
}));

router.post('/:jobId/pay/confirm', handle(async (req, res) => {
  const job = await awaitingPayment(req);
  const { paymentId, signature } = v.pick(req.body, { paymentId: v.text({ max: 60 }), signature: v.text({ max: 128 }) });
  const { secret } = razorpay.keys();
  const failed = new HttpError(400, 'We couldn’t confirm the payment. If money left your account, show the garage your receipt.');
  if (!job.orderId || !razorpay.signed(`${job.orderId}|${paymentId}`, signature, secret)) throw failed;
  const payment = await razorpay.api(`/payments/${encodeURIComponent(paymentId)}`);
  if (payment.order_id !== job.orderId || payment.amount !== total(job) || payment.status !== 'captured') throw failed;
  if (!(await markPaid({ _id: job._id }, paymentId))) throw new HttpError(409, 'This job was already settled. Check with the garage.');
  res.json({ status: 'paid' });
}));

module.exports = router;
