const crypto = require('crypto');
const Session = require('../models/session');
const User = require('../models/user');
const Staff = require('../models/staff');
const { HttpError, handle } = require('./http');
const { id } = require('./validate');

const DAY = 24 * 60 * 60 * 1000;
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');

async function startSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  await Session.create({ tokenHash: hash(token), userId, expiresAt: new Date(Date.now() + 30 * DAY) });
  return token;
}

const requireUser = handle(async (req, res, next) => {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) throw new HttpError(401, 'Sign in to continue');
  const session = await Session.findOne({ tokenHash: hash(token), expiresAt: { $gt: new Date() } });
  const user = session && (await User.findById(session.userId));
  if (!user) throw new HttpError(401, 'Sign in to continue');
  req.user = user;
  req.session = session;
  next();
});

const requireAdmin = (req, res, next) => {
  next(req.user.isAdmin ? undefined : new HttpError(404, 'We couldn’t find that page.'));
};

// The one place that decides who may act for a garage. 404, so outsiders learn nothing.
const requireStaff = (...roles) =>
  handle(async (req, res, next) => {
    const staff = await Staff.findOne({ garageId: id(req.params.garageId), userId: req.user._id });
    if (!staff) throw new HttpError(404, 'We couldn’t find that page.');
    if (!roles.includes(staff.role)) throw new HttpError(403, 'Only the garage owner can do this');
    req.staff = staff;
    next();
  });

module.exports = { hash, startSession, requireUser, requireAdmin, requireStaff };
