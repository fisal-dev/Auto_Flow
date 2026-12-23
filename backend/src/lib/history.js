const Job = require('../models/job');
const { total } = require('./timeline');

const SERVICE_EVERY_MONTHS = 6;

/** What this customer had done to each vehicle, and when its next full service is due. */
async function forVehicles(customerId) {
  // Only the customer's own bookings: a garage's walk-in records for the same plate stay with the garage.
  const jobs = await Job.find({ customerId, status: { $in: ['done', 'paid'] } })
    .sort({ scheduledFor: -1 })
    .limit(200)
    .populate('garageId', 'name');
  return (vehicleId) => {
    const mine = jobs.filter((j) => String(j.vehicleId) === vehicleId);
    const last = mine.find((j) => j.category === 'engine');
    let nextServiceDue = null;
    if (last) {
      const due = new Date(last.scheduledFor);
      due.setMonth(due.getMonth() + SERVICE_EVERY_MONTHS);
      nextServiceDue = due.toISOString();
    }
    const visits = mine.slice(0, 10).map((j) => ({ id: j.id, service: j.service, garage: j.garageId?.name ?? '', date: j.scheduledFor, totalPaise: total(j) }));
    return { history: visits, nextServiceDue };
  };
}

module.exports = { forVehicles };
