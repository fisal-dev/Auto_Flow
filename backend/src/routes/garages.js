const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const Garage = require('../models/garage');
const Staff = require('../models/staff');
const Job = require('../models/job');
const User = require('../models/user');
const mail = require('../lib/mail');
const { render } = require('../lib/email');
const { HttpError, handle } = require('../lib/http');
const v = require('../lib/validate');
const demo = require('../lib/demo');
const { requireUser, requireStaff } = require('../lib/auth');

const router = express.Router();

const fields = {
  name: v.text({ max: 60 }),
  area: v.text({ max: 60 }),
  address: v.text({ max: 200 }),
  phone: v.phone,
  vehicleKinds: v.listOf(v.oneOf(Garage.VEHICLE_KINDS), { max: 2 }),
  services: v.listOf(v.shape({ name: v.text({ max: 60 }), pricePaise: v.money }, { category: v.oneOf(Garage.CATEGORIES) }), { max: 30 }),
};
const MAX_GARAGES_PER_OWNER = 3;
const forOwner = (garage) => ({ ...garage.toPublic(), status: garage.status, nextName: garage.nextName ?? '' });

router.get('/', handle(async (req, res) => {
  const garages = await Garage.find({ status: 'approved' }).sort({ name: 1 }).limit(100);
  const rows = await Job.aggregate([
    { $match: { garageId: { $in: garages.map((g) => g._id) }, rating: { $gte: 1 } } },
    { $group: { _id: { garage: '$garageId', stars: '$rating' }, count: { $count: {} } } },
  ]);
  const sums = new Map();
  for (const { _id, count } of rows) {
    const sum = sums.get(String(_id.garage)) ?? { stars: 0, count: 0 };
    sums.set(String(_id.garage), { stars: sum.stars + _id.stars * count, count: sum.count + count });
  }
  const ratings = new Map([...sums].map(([garage, { stars, count }]) => [garage, { average: Math.round((stars / count) * 10) / 10, count }]));
  res.json({ garages: garages.map((g) => ({ ...g.toPublic(), rating: ratings.get(g.id) ?? null })) });
}));

router.get('/:garageId', handle(async (req, res) => {
  const garage = await Garage.findOne({ _id: v.id(req.params.garageId), status: 'approved' });
  if (!garage) throw new HttpError(404, 'We couldn’t find this garage. Refresh the page and try again.');
  res.json({ garage: garage.toPublic() });
}));

// The owner's view, which also works while the garage is waiting for approval.
router.get('/:garageId/manage', requireUser, requireStaff('owner'), handle(async (req, res) => {
  const garage = await Garage.findById(req.staff.garageId);
  if (!garage) throw new HttpError(404, 'We couldn’t find this garage. Refresh the page and try again.');
  res.json({ garage: forOwner(garage) });
}));

router.post('/', requireUser, demo.blockDemo, handle(async (req, res) => {
  const data = v.pick(req.body, fields);
  if ((await Garage.countDocuments({ createdBy: req.user._id })) >= MAX_GARAGES_PER_OWNER) {
    throw new HttpError(409, `You can register up to ${MAX_GARAGES_PER_OWNER} garages`);
  }
  const garage = await Garage.create({ ...data, createdBy: req.user._id });
  await Staff.create({ garageId: garage._id, userId: req.user._id, role: 'owner' });
  res.status(201).json({ garage: forOwner(garage) });
}));

router.patch('/:garageId', requireUser, demo.blockDemo, requireStaff('owner'), handle(async (req, res) => {
  const garage = await Garage.findById(req.staff.garageId);
  if (!garage) throw new HttpError(404, 'We couldn’t find this garage. Refresh the page and try again.');
  const { name, ...rest } = v.pick(req.body, {}, fields);
  garage.set(rest);
  if (name && garage.status === 'approved') {
    // Approval was for the old name, so a new one waits for an admin and the old one stays up.
    garage.nextName = name === garage.name ? undefined : name;
  } else if (name) garage.name = name;
  // Saving a rejected garage sends it for another look.
  if (garage.status === 'rejected') garage.status = 'pending';
  await garage.save();
  res.json({ garage: forOwner(garage) });
}));

router.get('/:garageId/staff', requireUser, requireStaff('owner'), handle(async (req, res) => {
  const staff = await Staff.find({ garageId: req.staff.garageId }).populate('userId', 'name email');
  res.json({
    staff: staff.filter((s) => s.userId).map((s) => ({ id: s.id, role: s.role, name: s.userId.name, email: s.userId.email })),
  });
}));

router.post('/:garageId/staff', requireUser, demo.blockDemo, requireStaff('owner'), handle(async (req, res) => {
  const { name, email } = v.pick(req.body, { name: v.text({ max: 60 }), email: v.email });
  // A demo account on a real garage would show its customers to every visitor.
  if (demo.isDemoEmail(email)) throw new HttpError(400, 'Use the manager’s own email address');
  let user = await User.findOne({ email });
  const isNew = !user;
  if (isNew) {
    // Nobody knows this password. The new manager sets their own with "Forgot password".
    const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
    user = await User.create({ name, email, passwordHash });
  }
  const staff = await Staff.create({ garageId: req.staff.garageId, userId: user._id, role: 'manager' });
  if (isNew) {
    mail.trySend({
      to: email,
      subject: 'You were added to a garage on AutoFlow',
      ...render({
        title: 'You can now run the garage desk',
        lines: [`You were added as a manager on AutoFlow. To set your password, choose "Forgot password" on the sign-in page and enter ${email}.`],
        button: { label: 'Go to sign in', path: '/sign-in?next=/desk' },
      }),
    });
  }
  res.status(201).json({ staff: { id: staff.id, role: staff.role } });
}));

router.delete('/:garageId/staff/:staffId', requireUser, demo.blockDemo, requireStaff('owner'), handle(async (req, res) => {
  const removed = await Staff.findOneAndDelete({ _id: v.id(req.params.staffId), garageId: req.staff.garageId, role: 'manager' });
  if (!removed) throw new HttpError(404, 'We couldn’t find this garage. Refresh the page and try again.');
  res.status(204).end();
}));

module.exports = router;
