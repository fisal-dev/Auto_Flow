const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const User = require('../models/user');
const Session = require('../models/session');
const Staff = require('../models/staff');
const mail = require('../lib/mail');
const { render } = require('../lib/email');
const { HttpError, handle } = require('../lib/http');
const v = require('../lib/validate');
const demo = require('../lib/demo');
const { hash, startSession, requireUser } = require('../lib/auth');

const CODE_MINUTES = 15;
const MAX_ATTEMPTS = 5;
// People are told plainly when an email has no account. The try limits on each route keep that from being used to test long lists.
const noAccount = () => new HttpError(404, 'There’s no AutoFlow account with this email. Check the spelling or create an account.');

module.exports = function authRoutes({ authLimit }) {
  const router = express.Router();
  const limit = (keyGenerator) =>
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: authLimit,
      standardHeaders: true,
      legacyHeaders: false,
      message: { message: 'Too many tries. Wait 15 minutes, then try again.' },
      ...(keyGenerator && { keyGenerator }),
    });
  const perIp = limit();
  const perAccount = limit((req) => String(req.body?.email || '').toLowerCase());

  router.post('/register', perIp, handle(async (req, res) => {
    const { name, email, password } = v.pick(req.body, { name: v.text({ max: 60 }), email: v.email, password: v.password });
    const { phone = '' } = v.pick(req.body, {}, { phone: v.phone });
    if (demo.isDemoEmail(email)) throw new HttpError(400, 'That email belongs to the demo. Use your own email address.');
    if (await User.exists({ email })) throw new HttpError(409, 'This email already has an account. Sign in, or reset the password if you forgot it.');
    const user = await User.create({ name, email, phone, passwordHash: await bcrypt.hash(password, 10) });
    res.status(201).json({ token: await startSession(user._id), user: user.toPublic() });
  }));

  router.post('/login', perIp, perAccount, handle(async (req, res) => {
    const { email, password } = v.pick(req.body, { email: v.email, password: v.secret });
    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user) throw noAccount();
    if (!(await bcrypt.compare(password, user.passwordHash))) throw new HttpError(401, 'That password is wrong. Try again, or choose “Forgot password”.');
    res.json({ token: await startSession(user._id), user: user.toPublic() });
  }));

  // One click in, no sign-up.
  router.post('/demo', perIp, handle(async (req, res) => {
    const { role } = v.pick(req.body, { role: v.oneOf(Object.keys(demo.USERS)) });
    await demo.ensure();
    const user = await User.findById(demo.USERS[role]._id);
    res.json({ token: await startSession(user._id), user: user.toPublic() });
  }));

  router.post('/logout', requireUser, handle(async (req, res) => {
    await req.session.deleteOne();
    res.status(204).end();
  }));

  router.post('/forgot', perIp, perAccount, handle(async (req, res) => {
    const { email } = v.pick(req.body, { email: v.email });
    const user = await User.findOne({ email });
    if (!user) throw noAccount();
    if (user.demo) throw new HttpError(400, 'The demo has no password. Use “Try the demo” on the sign-in page.');
    const code = String(crypto.randomInt(100000, 1000000));
    await User.updateOne(
      { _id: user._id },
      { resetHash: hash(code), resetExpires: new Date(Date.now() + CODE_MINUTES * 60 * 1000), resetAttempts: 0 },
    );
    const sent = await mail.trySend({
      to: email,
      subject: 'Your AutoFlow password code',
      ...render({
        title: 'Set a new password',
        preview: `Your code is ${code}. It works for ${CODE_MINUTES} minutes.`,
        lines: [`Enter this code on AutoFlow. It works for ${CODE_MINUTES} minutes.`],
        code,
        note: 'Did not ask for this? Ignore this email and your password stays the same. Never share the code with anyone.',
      }),
    });
    if (!sent) throw new HttpError(502, 'We couldn’t send the email just now. Wait a minute and try again.');
    res.json({ message: `We sent a 6-digit code to ${email}. It works for ${CODE_MINUTES} minutes. Check spam if you don’t see it.` });
  }));

  router.post('/reset', perIp, perAccount, handle(async (req, res) => {
    const { email, code, password } = v.pick(req.body, {
      email: v.email,
      code: v.text({ min: 6, max: 6 }),
      password: v.password,
    });
    // Counting the attempt and reading the code is one step, so parallel guesses cannot slip past the limit.
    const counted = await User.updateOne(
      { email, resetExpires: { $gt: new Date() }, resetAttempts: { $lt: MAX_ATTEMPTS } },
      { $inc: { resetAttempts: 1 } },
    );
    const user = await User.findOne({ email }).select('+resetHash +resetExpires +resetAttempts');
    if (!user) throw noAccount();
    if (counted.modifiedCount !== 1) {
      const live = user.resetExpires > new Date();
      throw new HttpError(400, live ? 'Too many wrong codes. Ask for a new one.' : 'That code has expired. Ask for a new one.');
    }
    if (user.resetHash !== hash(code)) throw new HttpError(400, 'That code is wrong. Check the latest email from us and try again.');
    await User.updateOne(
      { _id: user._id },
      { $set: { passwordHash: await bcrypt.hash(password, 10) }, $unset: { resetHash: 1, resetExpires: 1 } },
    );
    await Session.deleteMany({ userId: user._id });
    res.json({ message: 'Password changed. Sign in with the new one.' });
  }));

  router.get('/me', requireUser, handle(async (req, res) => {
    const staff = await Staff.find({ userId: req.user._id }).populate('garageId', 'name status');
    const garages = staff
      .filter((s) => s.garageId)
      .map((s) => ({ id: s.garageId.id, name: s.garageId.name, status: s.garageId.status, role: s.role }));
    res.json({ user: req.user.toPublic(), garages });
  }));

  router.patch('/me', requireUser, demo.blockDemo, handle(async (req, res) => {
    req.user.set(v.pick(req.body, {}, { name: v.text({ max: 60 }), phone: v.phone }));
    await req.user.save();
    res.json({ user: req.user.toPublic() });
  }));

  router.put('/password', requireUser, demo.blockDemo, perIp, handle(async (req, res) => {
    const { current, password } = v.pick(req.body, { current: v.secret, password: v.password });
    const user = await User.findById(req.user._id).select('+passwordHash');
    if (!(await bcrypt.compare(current, user.passwordHash))) {
      throw new HttpError(400, 'That isn’t your current password. Check it and try again.');
    }
    user.passwordHash = await bcrypt.hash(password, 10);
    await user.save();
    await Session.deleteMany({ userId: user._id, _id: { $ne: req.session._id } });
    res.status(204).end();
  }));

  return router;
};
