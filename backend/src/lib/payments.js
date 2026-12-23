const Job = require('../models/job');
const log = require('./log');
const { event } = require('./timeline');

// Safe to call twice: only a job that is done and unpaid changes.
async function markPaid(filter, paymentId) {
  const result = await Job.updateOne(
    { ...filter, status: 'done' },
    { $set: { status: 'paid', paidAt: new Date(), paidBy: 'razorpay', paymentId }, $push: { timeline: event('paid') }, $unset: { openKey: 1 } },
  );
  if (result.modifiedCount === 1) return true;
  const job = await Job.findOne(filter);
  if (job?.status === 'paid' && job.paymentId === paymentId) return true;
  log('error', 'payment received for a job that was not awaiting it', { jobId: job?.id, paymentId });
  return false;
}

module.exports = { markPaid };
