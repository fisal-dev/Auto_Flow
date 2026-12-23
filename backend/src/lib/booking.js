const Garage = require('../models/garage');
const Job = require('../models/job');
const { HttpError } = require('./http');
const { event, total } = require('./timeline');
const notify = require('./notify');

// Who may move a job, from which status, and to what. Anything not listed is refused.
const MOVES = {
  accept: { garage: ['requested'], to: 'accepted' },
  start: { garage: ['accepted'], to: 'in_progress' },
  finish: { garage: ['in_progress'], to: 'done' },
  'cash-paid': { garage: ['done'], to: 'paid' },
  cancel: { garage: ['requested', 'accepted'], customer: ['requested'], to: 'cancelled' },
};

async function move(filter, action, actor, reason) {
  const rule = Object.hasOwn(MOVES, action) ? MOVES[action] : null;
  if (!rule || !rule[actor]) throw new HttpError(404, 'We couldn’t find this job. Refresh the page and try again.');
  const { to } = rule;
  const update = { $set: { status: to, ...(to === 'paid' && { paidAt: new Date(), paidBy: 'cash' }), ...(to === 'cancelled' && { cancelledBy: actor, cancelReason: reason }) }, $push: { timeline: event(to, to === 'cancelled' ? reason : undefined) } };
  // A job cannot be finished while the customer still has a question to answer.
  const answered = action === 'finish' ? { 'extras.status': { $ne: 'pending' } } : {};
  if (to === 'paid' || to === 'cancelled') update.$unset = { openKey: 1 };
  // The status check and the change are one step, so two clicks cannot both succeed.
  const result = await Job.updateOne({ ...filter, ...answered, status: { $in: rule[actor] } }, update);
  if (result.modifiedCount === 1) {
    notify.moved(filter, to, actor);
    return to;
  }
  if (!(await Job.exists(filter))) throw new HttpError(404, 'We couldn’t find this job. Refresh the page and try again.');
  if (action === 'finish' && (await Job.exists({ ...filter, status: 'in_progress', 'extras.status': 'pending' }))) {
    throw new HttpError(409, 'The customer has not answered the extra work yet. Wait, or withdraw it.');
  }
  throw new HttpError(409, 'This job has already moved on. Refresh to see it.');
}

const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);

async function create({ garageId, serviceIds, vehicle, ...rest }) {
  const garage = await Garage.findOne({ _id: garageId, status: 'approved' });
  if (!garage) throw new HttpError(404, 'This garage isn’t taking bookings right now. Pick another one.');
  const chosen = serviceIds.map((id) => garage.services.id(id));
  if (chosen.some((s) => !s)) throw new HttpError(404, 'The garage no longer offers one of these services. Refresh and choose again.');
  const services = chosen.map(({ name, pricePaise, category }) => ({ name, pricePaise, category }));
  if (!garage.vehicleKinds.includes(vehicle.type === 'bike' ? 'bike' : 'car')) {
    throw new HttpError(400, 'This garage doesn’t work on that kind of vehicle. Pick another garage or vehicle.');
  }
  const openKey = `${garage.id}:${vehicle.id}`;
  const duplicate = new HttpError(409, 'This vehicle already has an open booking at this garage. Finish or cancel it first.');
  if (await Job.exists({ openKey })) throw duplicate;
  try {
    // The unique index on openKey settles two bookings sent at the same moment.
    return await Job.create({
      ...rest,
      garageId: garage._id,
      vehicleId: vehicle._id,
      services,
      service: listed(services.map((s) => s.name)),
      // An engine service sets the next reminder, so it counts whichever order it was picked in.
      category: services.some((s) => s.category === 'engine') ? 'engine' : services[0].category,
      pricePaise: services.reduce((sum, s) => sum + s.pricePaise, 0),
      openKey,
      timeline: [event(rest.status ?? 'requested')],
    });
  } catch (err) {
    throw err.code === 11000 ? duplicate : err;
  }
}

const vehicleOf = (job) => {
  const x = job.vehicleId;
  return x ? { plate: x.plate, type: x.type, make: x.make, model: x.get('model') } : null;
};
const common = (job) => ({
  id: job.id,
  status: job.status,
  service: job.service,
  // Jobs from before several services could be booked have just the one.
  services: job.services?.length ? job.services.map((s) => ({ name: s.name, pricePaise: s.pricePaise })) : [{ name: job.service, pricePaise: job.pricePaise }],
  pricePaise: job.pricePaise,
  totalPaise: total(job),
  scheduledFor: job.scheduledFor,
  vehicle: vehicleOf(job),
  extras: job.extras.filter((e) => e.status !== 'withdrawn').map((e) => ({ id: e.id, title: e.title, pricePaise: e.pricePaise, status: e.status, hasPhoto: e.hasPhoto })),
  timeline: job.timeline.map((t) => ({ kind: t.kind, text: t.text, at: t.at })),
});

const forCustomer = (job) => {
  const g = job.garageId;
  return {
    ...common(job),
    rating: job.rating ?? null,
    cancelledBy: job.cancelledBy ?? null,
    cancelReason: job.cancelReason ?? '',
    garage: g ? { id: g.id, name: g.name, area: g.area, phone: g.phone } : null,
  };
};

const forGarage = (job) => ({
  ...common(job),
  walkIn: !job.customerId,
  customer: job.customerId
    ? { name: job.customerId.name, phone: job.customerId.phone }
    : { name: job.walkIn?.name, phone: job.walkIn?.phone },
});

module.exports = { move, create, forCustomer, forGarage };
