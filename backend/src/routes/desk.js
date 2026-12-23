const express = require('express');
const Job = require('../models/job');
const Vehicle = require('../models/vehicle');
const { handle } = require('../lib/http');
const v = require('../lib/validate');
const { requireUser, requireStaff } = require('../lib/auth');
const booking = require('../lib/booking');
const extras = require('../lib/extras');

// The garage desk. Mounted at /garages/:garageId/jobs; every query is limited to that garage.
const router = express.Router({ mergeParams: true });
router.use(requireUser, requireStaff('owner', 'manager'));

router.get('/', handle(async (req, res) => {
  const { status } = v.pick(req.query, {}, { status: v.oneOf(Job.STATUSES) });
  const jobs = await Job.find({ garageId: req.staff.garageId, ...(status && { status }) })
    .sort({ scheduledFor: -1 })
    .limit(200)
    .populate('vehicleId', 'plate type make model')
    .populate('customerId', 'name phone');
  res.json({ jobs: jobs.map(booking.forGarage) });
}));

// Someone at the counter without an account.
router.post('/', handle(async (req, res) => {
  const data = v.pick(req.body, {
    name: v.text({ max: 60 }),
    phone: v.phone,
    plate: v.plate,
    type: v.oneOf(Vehicle.BODY_TYPES),
    serviceIds: v.ids,
  });
  const vehicle = (await Vehicle.findOne({ plate: data.plate })) || (await Vehicle.create({ plate: data.plate, type: data.type }));
  const job = await booking.create({
    garageId: req.staff.garageId,
    serviceIds: data.serviceIds,
    vehicle,
    walkIn: { name: data.name, phone: data.phone },
    scheduledFor: new Date(),
    status: 'accepted',
  });
  res.status(201).json({ job: { id: job.id, status: job.status, service: job.service, pricePaise: job.pricePaise } });
}));

const here = (req) => ({ _id: v.id(req.params.jobId), garageId: req.staff.garageId });

router.post('/:jobId/extras', handle(async (req, res) => {
  res.status(201).json({ id: await extras.add(here(req), req.body, { demo: req.user.demo }) });
}));

router.get('/:jobId/extras/:extraId/photo', handle(async (req, res) => {
  res.json({ photo: await extras.picture(here(req), req.params.extraId) });
}));

// Someone with an account answers for themselves. For a walk-in, the desk records what they said.
router.post('/:jobId/extras/:extraId/:answer', handle(async (req, res) => {
  const { answer } = v.pick(req.params, { answer: v.oneOf(['approve', 'decline', 'withdraw']) });
  const filter = { ...here(req), ...(answer !== 'withdraw' && { customerId: null }) };
  res.json({ status: await extras.answer(filter, req.params.extraId, answer) });
}));

router.post('/:jobId/:action', handle(async (req, res) => {
  const { reason } = v.pick(req.body, {}, { reason: v.text({ max: 120 }) });
  res.json({ status: await booking.move(here(req), req.params.action, 'garage', reason) });
}));

module.exports = router;
