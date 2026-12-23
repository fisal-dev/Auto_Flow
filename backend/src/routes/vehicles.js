const express = require('express');
const Vehicle = require('../models/vehicle');
const Job = require('../models/job');
const { HttpError, handle } = require('../lib/http');
const v = require('../lib/validate');
const demo = require('../lib/demo');
const history = require('../lib/history');
const { requireUser } = require('../lib/auth');

const router = express.Router();
router.use(requireUser);

const details = { type: v.oneOf(Vehicle.BODY_TYPES), make: v.text({ max: 40 }), model: v.text({ max: 40 }) };

// Every query names the owner, so one customer can never reach another's vehicle.
const own = (req) => ({ _id: v.id(req.params.vehicleId), ownerId: req.user._id });

router.get('/', handle(async (req, res) => {
  const vehicles = await Vehicle.find({ ownerId: req.user._id }).sort({ createdAt: -1 }).limit(50);
  const past = await history.forVehicles(req.user._id);
  res.json({ vehicles: vehicles.map((x) => ({ ...x.toPublic(), ...past(x.id) })) });
}));

router.post('/', handle(async (req, res) => {
  const data = v.pick(req.body, { plate: v.plate, type: details.type }, { make: details.make, model: details.model });
  if (!req.user.demo && data.plate.startsWith(demo.PLATE_PREFIX)) throw new HttpError(400, 'That number is kept for the demo. Enter your own vehicle number.');
  const taken = new HttpError(409, 'This vehicle number is already on an account. Check the number.');
  let vehicle = await Vehicle.findOne({ plate: data.plate });
  if (vehicle) {
    // A garage may have added this plate for a walk-in. Claiming it shows none of those jobs:
    // a customer only sees jobs booked under their own account.
    const claimed = await Vehicle.updateOne({ _id: vehicle._id, ownerId: null }, { ...data, ownerId: req.user._id });
    if (claimed.modifiedCount !== 1) throw taken;
    vehicle = await Vehicle.findById(vehicle._id);
  } else {
    vehicle = await Vehicle.create({ ...data, ownerId: req.user._id });
  }
  res.status(201).json({ vehicle: vehicle.toPublic() });
}));

router.patch('/:vehicleId', handle(async (req, res) => {
  const vehicle = await Vehicle.findOne(own(req));
  if (!vehicle) throw new HttpError(404, 'We couldn’t find this vehicle. Refresh the page and try again.');
  vehicle.set(v.pick(req.body, {}, details));
  await vehicle.save();
  res.json({ vehicle: vehicle.toPublic() });
}));

router.delete('/:vehicleId', handle(async (req, res) => {
  const vehicle = await Vehicle.findOne(own(req));
  if (!vehicle) throw new HttpError(404, 'We couldn’t find this vehicle. Refresh the page and try again.');
  // Garages keep their job history, so the vehicle is only unlinked when it has jobs.
  if (await Job.exists({ vehicleId: vehicle._id })) {
    vehicle.ownerId = null;
    await vehicle.save();
  } else {
    await vehicle.deleteOne();
  }
  res.status(204).end();
}));

module.exports = router;
