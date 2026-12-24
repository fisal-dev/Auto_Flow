// The "Try the demo" data. A reset only ever touches what belongs to the demo accounts and sample garages.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { Schema, model, Types } = require('mongoose');
const User = require('../models/user');
const Garage = require('../models/garage');
const Staff = require('../models/staff');
const Vehicle = require('../models/vehicle');
const Job = require('../models/job');
const Session = require('../models/session');
const Photo = require('../models/photo');
const { HttpError } = require('./http');
const { event } = require('./timeline');
const SAMPLE_PHOTO = require('./demo-photo');

const DAY = 24 * 60 * 60 * 1000;
const HOUR = DAY / 24;
const IST = 5.5 * HOUR;
/** A clock time in India, counted in whole days from today, wherever the server runs. */
const slot = (days, hour) => new Date(Math.floor((Date.now() + IST) / DAY) * DAY - IST + days * DAY + hour * HOUR);
// ".invalid" can never receive mail, and nobody can sign up with it.
const DOMAIN = '@demo.autoflow.invalid';
// Not a real state code, so the demo points to no place, and nobody else can register one.
const PLATE_PREFIX = 'AB12DEM';

// Raise this when the sample data changes, so an existing demo is rebuilt without waiting a day.
const VERSION = 7;
const State = model('DemoState', new Schema({ _id: String, seededAt: Date, version: Number }));

// Fixed ids, so links and walk-in QR codes keep working after a reset.
const oid = (n) => new Types.ObjectId(`de0000000000000000000${String(n).padStart(3, '0')}`);
const USERS = {
  customer: { _id: oid(1), name: 'Demo Customer', email: `customer${DOMAIN}` },
  owner: { _id: oid(2), name: 'Demo Owner', email: `owner${DOMAIN}` },
};
const service = (n, name, rupees, category) => ({ _id: oid(n), name, pricePaise: rupees * 100, category });
// The demo jobs below use each garage's first services by position, so new ones go at the end.
const GARAGES = [
  {
    _id: oid(10), name: 'Shree Motors', vehicleKinds: ['car', 'bike'],
    services: [
      service(11, 'General service', 2500, 'engine'), service(12, 'Brake pads', 1800, 'brakes'), service(13, 'AC repair', 2200, 'interior'),
      service(14, 'Oil and filter change', 1200, 'engine'), service(15, 'Interior deep clean', 900, 'interior'),
      service(16, 'Battery replacement', 4500, 'rear'), service(17, 'Foam wash', 400, 'paint'), service(18, 'Puncture repair', 200, 'tyres'),
    ],
  },
  {
    _id: oid(20), name: 'Torque Garage', vehicleKinds: ['car'],
    services: [
      service(21, 'Full service', 3200, 'engine'), service(22, 'Wheel alignment', 700, 'tyres'), service(23, 'Disc resurfacing', 900, 'brakes'),
      service(24, 'Seat covers', 3500, 'interior'), service(25, 'Tail light repair', 600, 'rear'), service(26, 'PUC emission check', 150, 'rear'),
      service(27, 'Polish and wax', 900, 'paint'), service(28, 'Dent repair', 1500, 'paint'), service(29, 'New tyre fitting', 400, 'tyres'),
    ],
  },
  { _id: oid(30), name: 'Two Wheel Works', vehicleKinds: ['bike'], services: [service(31, 'Bike service', 800, 'engine'), service(32, 'Chain and brakes', 500, 'brakes')] },
];

const forbidden = () => new HttpError(403, 'Demo accounts can’t do that. Sign up to try it with your own account.');
const blockDemo = (req, res, next) => next(req.user.demo ? forbidden() : undefined);
const isDemoEmail = (email) => email.endsWith(DOMAIN);

async function clear() {
  const userIds = Object.values(USERS).map((u) => u._id);
  const garageIds = await Garage.find({ $or: [{ demo: true }, { createdBy: { $in: userIds } }] }).distinct('_id');
  const doomed = { $or: [{ garageId: { $in: garageIds } }, { customerId: { $in: userIds } }] };
  const touched = await Job.find(doomed).distinct('vehicleId');
  await Photo.deleteMany({ jobId: { $in: await Job.find(doomed).distinct('_id') } });
  await Job.deleteMany(doomed);
  const vehicles = await Vehicle.find({ $or: [{ _id: { $in: touched } }, { ownerId: { $in: userIds } }] });
  for (const vehicle of vehicles) {
    // A real customer's vehicle stays, whoever booked it.
    if (vehicle.ownerId && !userIds.some((id) => id.equals(vehicle.ownerId))) continue;
    // A real garage may have history for this plate, so it is only unlinked.
    if (await Job.exists({ vehicleId: vehicle._id })) await Vehicle.updateOne({ _id: vehicle._id }, { ownerId: null });
    else await vehicle.deleteOne();
  }
  await Staff.deleteMany({ $or: [{ garageId: { $in: garageIds } }, { userId: { $in: userIds } }] });
  await Garage.deleteMany({ _id: { $in: garageIds } });
  await Session.deleteMany({ userId: { $in: userIds } });
}

async function seed() {
  await clear();
  // Nobody knows this password; the demo button is the only way in.
  const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
  for (const { _id, ...user } of Object.values(USERS)) {
    await User.updateOne({ _id }, { $set: { phone: '', ...user, passwordHash, demo: true, isAdmin: false } }, { upsert: true });
  }
  for (const garage of GARAGES) {
    await Garage.create({
      ...garage, // no area or address: the demo names no place
      status: 'approved', demo: true, createdBy: USERS.owner._id,
    });
    await Staff.create({ garageId: garage._id, userId: USERS.owner._id, role: 'owner' });
  }

  const vehicle = (n, type, make, name, ownerId = null) =>
    Vehicle.findOneAndUpdate(
      { plate: `${PLATE_PREFIX}000${n}` },
      { type, make, model: name, ownerId },
      { upsert: true, returnDocument: 'after' },
    );
  const mine = USERS.customer._id;
  const swift = await vehicle(1, 'hatch', 'Maruti', 'Swift', mine);
  const activa = await vehicle(2, 'bike', 'Honda', 'Activa', mine);
  const i20 = await vehicle(3, 'hatch', 'Hyundai', 'i20');
  const nexon = await vehicle(4, 'suv', 'Tata', 'Nexon');
  const city = await vehicle(5, 'sedan', 'Honda', 'City');

  const [shree, torque, wheels] = GARAGES;
  // Plausible times for how each sample job got to where it is.
  // Booked the day before, started at the booked time.
  const OFFSET = { requested: -20 * HOUR, accepted: -19.5 * HOUR, in_progress: 0.2 * HOUR, done: 2 * HOUR, paid: 2.4 * HOUR };
  const history = (status, at) => {
    const steps = Object.keys(OFFSET);
    return steps.slice(0, steps.indexOf(status) + 1).map((kind) => ({ kind, at: new Date(at.getTime() + OFFSET[kind]) }));
  };
  const job = (garage, car, index, status, days, hour, who) => {
    // Work that has started must have started already: before that hour, it is yesterday's. A booking still to come is the next one.
    let at = slot(days, hour);
    if (status === 'accepted' ? at < Date.now() : at.getTime() + OFFSET[status] > Date.now()) at = slot(days + (status === 'accepted' ? 1 : -1), hour);
    const { name, pricePaise, category } = garage.services[index];
    const open = !['paid', 'cancelled'].includes(status);
    return Job.create({
      garageId: garage._id, vehicleId: car._id, service: name, category, pricePaise, status,
      scheduledFor: at,
      ...(who ? { walkIn: { name: who } } : { customerId: mine }),
      ...(open && { openKey: `${garage._id}:${car.id}` }),
      ...(status === 'paid' && { paidAt: new Date(at.getTime() + OFFSET.paid), paidBy: 'cash' }),
      timeline: history(status, at),
    });
  };
  // The demo customer's live job: in the workshop, with a question waiting for an answer.
  const live = await job(shree, swift, 0, 'in_progress', 0, 10);
  const extra = { _id: oid(40), title: 'Front brake pads are worn out', pricePaise: 180000, hasPhoto: true };
  await Photo.create({ _id: extra._id, jobId: live._id, data: Buffer.from(SAMPLE_PHOTO, 'base64') });
  await Job.updateOne({ _id: live._id }, { $push: { extras: extra, timeline: event('extra_asked', extra.title) } });
  await job(wheels, activa, 0, 'done', -1, 11);
  await job(shree, swift, 1, 'paid', -20, 16);
  // Nearly six months old, so the demo shows a reminder, and rated so one garage shows stars.
  const older = await job(torque, swift, 0, 'paid', -170, 9.5);
  await Job.updateOne({ _id: older._id }, { rating: 4 });
  await job(shree, i20, 2, 'in_progress', 0, 11.5, 'Rahul');
  await job(shree, nexon, 0, 'accepted', 0, 16, 'Priya');
  await job(shree, city, 1, 'done', 0, 9, 'Imran');
}

let running = null;
/** Seeds the demo if it is missing or a day old. Calls that arrive together share one run. */
function ensure() {
  // One server process is assumed (one Render instance).
  running ??= (async () => {
    const state = await State.findById('demo');
    if (state && state.version === VERSION && Date.now() - state.seededAt < DAY) return;
    await seed();
    await State.updateOne({ _id: 'demo' }, { seededAt: new Date(), version: VERSION }, { upsert: true });
  })().finally(() => {
    running = null;
  });
  return running;
}

module.exports = { ensure, blockDemo, forbidden, isDemoEmail, PLATE_PREFIX, USERS };
