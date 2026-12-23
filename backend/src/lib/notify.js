// Emails about bookings and garages. Sent in the background: a mail problem never holds up or fails a request.
const { render, rupees, when, plate } = require('./email');
const Garage = require('../models/garage');
const Job = require('../models/job');
const Staff = require('../models/staff');
const User = require('../models/user');
const log = require('./log');
const mail = require('./mail');
const { total } = require('./timeline');

const background = (task) => (...args) => {
  task(...args).catch((err) => log('error', 'notification failed', { error: err.message }));
};
// Demo accounts have no real inbox.
const write = (user, subject, content) => user && !user.demo && mail.trySend({ to: user.email, subject, ...render(content) });

async function load(filter) {
  const job = await Job.findOne(filter).populate('customerId', 'name email phone demo').populate('garageId', 'name area address phone demo').populate('vehicleId', 'plate');
  return job?.garageId ? { job, customer: job.customerId, garage: job.garageId, vehicle: job.vehicleId?.plate } : null;
}
async function toStaff(garage, subject, content) {
  if (garage.demo) return;
  const staff = await Staff.find({ garageId: garage._id }).populate('userId', 'name email demo');
  await Promise.all(staff.map((s) => write(s.userId, subject, content)));
}

// Every line of the bill, then the total.
const bill = (job) => {
  const services = job.services?.length ? job.services : [{ name: job.service, pricePaise: job.pricePaise }];
  const extras = job.extras.filter((e) => e.status === 'approved').map((e) => [e.title, rupees(e.pricePaise)]);
  return { rows: [...services.map((s) => [s.name, rupees(s.pricePaise)]), ...extras], total: ['Total', rupees(total(job))] };
};
const seeBooking = { label: 'See my booking', path: '/bookings' };

const booked = background(async (jobId) => {
  const x = await load({ _id: jobId });
  if (!x) return;
  const { rows, total: sum } = bill(x.job);
  await toStaff(x.garage, `New booking: ${x.job.service}`, {
    title: 'New booking request',
    preview: `${x.customer?.name ?? 'A customer'}, ${when(x.job.scheduledFor)}`,
    lines: [`${x.customer?.name ?? 'A customer'} wants to bring this vehicle to ${x.garage.name}.`],
    vehicle: x.vehicle,
    rows: [['When', when(x.job.scheduledFor)], ...(x.customer?.phone ? [['Phone', x.customer.phone]] : []), ...rows],
    total: sum,
    button: { label: 'Accept or decline', path: '/desk' },
  });
});

const TO_CUSTOMER = {
  accepted: (x) => [`${x.garage.name} accepted your booking`, {
    title: 'Your booking is accepted',
    preview: `${when(x.job.scheduledFor)} at ${x.garage.name}`,
    lines: [`${x.garage.name} is expecting you.`],
    rows: [['When', when(x.job.scheduledFor)], ['Where', `${x.garage.address}, ${x.garage.area}`], ['Phone', x.garage.phone], ...bill(x.job).rows],
    total: bill(x.job).total,
  }],
  done: (x) => [`${x.vehicle ? plate(x.vehicle) : 'Your vehicle'} is ready to collect`, {
    title: 'Your vehicle is ready',
    lines: [`${x.garage.name} has finished the work. Pay online now, or at the garage when you collect it.`],
    ...bill(x.job),
    button: { label: `Pay ${rupees(total(x.job))}`, path: '/bookings' },
  }],
  cancelled: (x) => [`${x.garage.name} could not take your booking`, {
    title: 'This booking was declined',
    lines: [`${x.garage.name} can’t take it this time. You can pick another day, or another garage.`],
    rows: [['When', when(x.job.scheduledFor)], ['Service', x.job.service], ...(x.job.cancelReason ? [['Reason', x.job.cancelReason]] : [])],
    button: { label: 'Find another garage', path: '/garages' },
  }],
};

/** A job moved on. The customer hears about the garage's steps, the garage about a cancelled booking. */
const moved = background(async (filter, status, actor) => {
  const x = await load(filter);
  if (!x) return;
  if (actor === 'customer') {
    if (status === 'cancelled') {
      await toStaff(x.garage, `Booking cancelled: ${x.job.service}`, {
        title: 'A customer cancelled',
        lines: [`${x.customer?.name ?? 'The customer'} is no longer coming.`],
        vehicle: x.vehicle,
        rows: [['When', when(x.job.scheduledFor)], ['Service', x.job.service]],
        button: { label: 'Open the desk', path: '/desk' },
      });
    }
    return;
  }
  const make = TO_CUSTOMER[status];
  if (!make) return;
  const [subject, content] = make(x);
  await write(x.customer, subject, { vehicle: x.vehicle, button: seeBooking, ...content });
});

const asked = background(async (filter, title, pricePaise) => {
  const x = await load(filter);
  if (!x) return;
  await write(x.customer, `${x.garage.name} needs your answer`, {
    title: 'The garage found something',
    preview: `${title}, ${rupees(pricePaise)} extra`,
    lines: [`While working on your vehicle, ${x.garage.name} found more to do. Nothing is added to your bill unless you say yes.`],
    vehicle: x.vehicle,
    rows: [[title, `${rupees(pricePaise)} extra`]],
    total: ['New total if you say yes', rupees(total(x.job) + pricePaise)],
    button: { label: 'Say yes or no', path: '/bookings' },
  });
});

const reviewed = background(async (garageId, approved) => {
  const garage = await Garage.findById(garageId);
  if (!garage || garage.demo) return;
  const owner = await User.findById(garage.createdBy);
  await write(owner, approved ? `${garage.name} is live on AutoFlow` : `${garage.name} was not approved`, approved
    ? { title: 'Your garage is live', lines: [`Customers can now find and book ${garage.name}. New requests show up on your desk.`], button: { label: 'Open the desk', path: '/desk' } }
    : { title: 'Your garage was not approved', lines: [`Check the name, address, phone and services of ${garage.name}. Saving them sends it for approval again.`], button: { label: 'Check the details', path: `/garage/${garage.id}` } });
});

module.exports = { booked, moved, asked, reviewed };
