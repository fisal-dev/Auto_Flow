const express = require('express');
const Garage = require('../models/garage');
const { HttpError, handle } = require('../lib/http');
const v = require('../lib/validate');
const notify = require('../lib/notify');
const { requireUser, requireAdmin } = require('../lib/auth');

const router = express.Router();
// What an admin needs to decide: who is behind the garage and what it offers.
const forAdmin = (g) => ({
  ...g.toPublic(),
  status: g.status,
  nextName: g.nextName ?? '',
  createdAt: g.createdAt,
  owner: g.createdBy ? { name: g.createdBy.name, email: g.createdBy.email, phone: g.createdBy.phone } : null,
});
router.use(requireUser, requireAdmin);

router.get('/garages', handle(async (req, res) => {
  const { status = 'pending' } = v.pick(req.query, {}, { status: v.oneOf(['pending', 'approved', 'rejected']) });
  // The demo garages look after themselves. Approved garages asking for a new name wait in the same list as new ones.
  const which = status === 'pending' ? { $or: [{ status }, { nextName: { $gt: '' } }] } : { status };
  const garages = await Garage.find({ ...which, demo: { $ne: true } }).sort({ createdAt: 1 }).limit(100).populate('createdBy', 'name email phone');
  res.json({ garages: garages.map(forAdmin) });
}));

router.patch('/garages/:garageId', handle(async (req, res) => {
  const { status } = v.pick(req.body, { status: v.oneOf(['approved', 'rejected']) });
  const garage = await Garage.findOne({ _id: v.id(req.params.garageId), demo: { $ne: true } });
  if (!garage) throw new HttpError(404, 'This garage is no longer waiting. Refresh the page.');
  if (garage.status === 'approved' && garage.nextName) {
    // Only the new name is in question here; the garage itself stays approved.
    if (status === 'approved') garage.name = garage.nextName;
    garage.nextName = undefined;
    await garage.save();
  } else if (garage.status !== status) {
    garage.status = status;
    await garage.save();
    notify.reviewed(garage._id, status === 'approved');
  }
  res.json({ garage: { ...garage.toPublic(), status: garage.status } });
}));

module.exports = router;
