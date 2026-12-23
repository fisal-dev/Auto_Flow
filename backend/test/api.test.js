// Run against a throwaway database: MONGODB_TEST_URI=mongodb://127.0.0.1:27017/autoflow_test npm test
// The database is emptied before the run.
process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const createApp = require('../src/app');
const mail = require('../src/lib/mail');
const User = require('../src/models/user');
const Session = require('../src/models/session');

const uri = process.env.MONGODB_TEST_URI;
if (!uri || !/test/i.test(uri)) throw new Error('Set MONGODB_TEST_URI to a database with "test" in its name');

let server;
let base;
const sent = [];
mail.send = async (message) => sent.push(message);

test.before(async () => {
  await mongoose.connect(uri);
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  server = createApp({ authLimit: 1000 }).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => {
  server.close();
  await mongoose.disconnect();
});

async function call(method, path, { token, body, raw, headers = {} } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }), ...headers },
    body: raw ?? (body && JSON.stringify(body)),
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, body: text ? JSON.parse(text) : null };
}

const password = 'correct-horse-9';
const signUp = async (name) =>
  (await call('POST', '/api/v1/auth/register', { body: { name, email: `${name}@test.dev`, password, phone: '9876500001' } })).body.token;
const garageBody = {
  name: 'Shree Motors',
  area: 'Test Area',
  address: '1 Test Road',
  phone: '9876543210',
  vehicleKinds: ['car'],
  services: [{ name: 'General service', pricePaise: 250000 }],
};
const SECRETS = /passwordHash|resetHash|resetExpires|tokenHash|resetAttempts/;

test('sign up, sign in and sign out', async () => {
  const token = await signUp('asha');
  const me = await call('GET', '/api/v1/auth/me', { token });
  assert.equal(me.status, 200);
  assert.doesNotMatch(me.text, SECRETS);
  const login = await call('POST', '/api/v1/auth/login', { body: { email: 'ASHA@test.dev', password } });
  assert.equal(login.status, 200);
  assert.doesNotMatch(login.text, SECRETS);
  assert.equal((await call('POST', '/api/v1/auth/logout', { token })).status, 204);
  assert.equal((await call('GET', '/api/v1/auth/me', { token })).status, 401);
});

test('operator objects cannot reach login or reset', async () => {
  await signUp('ravi');
  const attempts = [
    ['/api/v1/auth/login', { email: { $ne: null }, password }],
    ['/api/v1/auth/login', { email: 'ravi@test.dev', password: { $ne: null } }],
    ['/api/v1/auth/reset', { email: 'ravi@test.dev', code: { $ne: null }, password: 'brand-new-pass' }],
    ['/api/v1/auth/forgot', { email: { $ne: null } }],
  ];
  for (const [path, body] of attempts) assert.equal((await call('POST', path, { body })).status, 400, path);
  assert.equal((await call('POST', '/api/v1/user/verify-device', { body: { deviceToken: { $ne: null } } })).status, 404);
});

test('profile updates only change name and phone, and never return the hash', async () => {
  const token = await signUp('meera');
  const res = await call('PATCH', '/api/v1/auth/me', {
    token,
    body: { name: 'Meera S', isAdmin: true, email: 'other@test.dev', passwordHash: 'x', role: 'owner' },
  });
  assert.equal(res.status, 200);
  assert.doesNotMatch(res.text, SECRETS);
  const user = await User.findOne({ email: 'meera@test.dev' });
  assert.equal(user.isAdmin, false);
  assert.equal(user.name, 'Meera S');
  assert.equal((await call('GET', '/api/v1/admin/garages', { token })).status, 404);
});

test('reset code is emailed, never returned, limited to 5 tries, and signs out sessions', async () => {
  const token = await signUp('kiran');
  const unknown = await call('POST', '/api/v1/auth/forgot', { body: { email: 'nobody@test.dev' } });
  const known = await call('POST', '/api/v1/auth/forgot', { body: { email: 'kiran@test.dev' } });
  assert.equal(unknown.status, 404);
  assert.match(unknown.body.message, /no AutoFlow account/);
  assert.equal(sent.some((m) => m.to === 'nobody@test.dev'), false, 'nothing is sent to an email without an account');
  assert.equal(known.status, 200);
  assert.match(known.body.message, /sent a 6-digit code to kiran@test\.dev/);
  assert.doesNotMatch(known.text, new RegExp(sent.filter((m) => m.to === 'kiran@test.dev').at(-1).text.match(/\b\d{6}\b/)[0]));
  const signIn = (email) => call('POST', '/api/v1/auth/login', { body: { email, password: 'not-the-password' } });
  assert.equal((await signIn('nobody@test.dev')).status, 404);
  assert.equal((await signIn('kiran@test.dev')).status, 401);
  const code = () => sent.filter((m) => m.to === 'kiran@test.dev').at(-1).text.match(/\b\d{6}\b/)[0];
  const wrong = () => (code() === '111111' ? '222222' : '111111');
  const reset = (value) =>
    call('POST', '/api/v1/auth/reset', { body: { email: 'kiran@test.dev', code: value, password: 'brand-new-pass' } });
  const first = code();
  await Promise.all(Array.from({ length: 8 }, () => reset(wrong())));
  assert.equal((await reset(first)).status, 400, 'right code after too many tries');
  await call('POST', '/api/v1/auth/forgot', { body: { email: 'kiran@test.dev' } });
  assert.equal((await reset(code())).status, 200);
  assert.equal((await reset(code())).status, 400, 'code works once');
  assert.equal((await call('GET', '/api/v1/auth/me', { token })).status, 401);
});

test('changing the password signs out other devices', async () => {
  const first = await signUp('dev');
  const second = (await call('POST', '/api/v1/auth/login', { body: { email: 'dev@test.dev', password } })).body.token;
  const change = await call('PUT', '/api/v1/auth/password', { token: first, body: { current: password, password: 'another-pass-1' } });
  assert.equal(change.status, 204);
  assert.equal((await call('GET', '/api/v1/auth/me', { token: first })).status, 200);
  assert.equal((await call('GET', '/api/v1/auth/me', { token: second })).status, 401);
});

test('expired and made-up tokens are refused; stored tokens are hashed', async () => {
  const token = await signUp('neha');
  assert.equal(await Session.countDocuments({ tokenHash: token }), 0);
  await Session.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
  assert.equal((await call('GET', '/api/v1/auth/me', { token })).status, 401);
  assert.equal((await call('GET', '/api/v1/auth/me', { token: 'made-up' })).status, 401);
});

test('garages: hidden until approved, private to their own staff', async () => {
  const owner = await signUp('owner1');
  const other = await signUp('owner2');
  const admin = await signUp('admin');
  await User.updateOne({ email: 'admin@test.dev' }, { isAdmin: true });

  const made = await call('POST', '/api/v1/garages', { token: owner, body: { ...garageBody, status: 'approved' } });
  assert.equal(made.status, 201);
  assert.equal(made.body.garage.status, 'pending');
  const id = made.body.garage.id;
  await call('POST', '/api/v1/garages', { token: other, body: { ...garageBody, name: 'Other Garage' } });

  assert.equal((await call('GET', '/api/v1/garages')).body.garages.length, 0);
  assert.equal((await call('PATCH', `/api/v1/admin/garages/${id}`, { token: owner, body: { status: 'approved' } })).status, 404);
  assert.equal((await call('PATCH', `/api/v1/admin/garages/${id}`, { token: admin, body: { status: 'approved' } })).status, 200);
  const list = await call('GET', '/api/v1/garages');
  assert.equal(list.body.garages.length, 1);
  assert.doesNotMatch(list.text, /createdBy/);

  for (const [method, path, body] of [
    ['PATCH', `/api/v1/garages/${id}`, { name: 'Stolen' }],
    ['GET', `/api/v1/garages/${id}/staff`],
    ['POST', `/api/v1/garages/${id}/staff`, { name: 'x', email: 'x@test.dev' }],
  ]) {
    assert.equal((await call(method, path, { token: other, body })).status, 404, `${method} ${path}`);
  }

  assert.equal((await call('GET', `/api/v1/garages/${id}/manage`, { token: owner })).body.garage.status, 'approved');
  assert.equal((await call('GET', `/api/v1/garages/${id}/manage`, { token: other })).status, 404);

  const added = await call('POST', `/api/v1/garages/${id}/staff`, { token: owner, body: { name: 'Manu', email: 'manu@test.dev' } });
  assert.equal(added.status, 201);
  assert.equal(added.body.staff.role, 'manager');
  assert.equal((await call('POST', '/api/v1/auth/login', { body: { email: 'manu@test.dev', password: 'welcome123' } })).status, 401);

  // A manager can't run the garage, and nobody can remove the owner.
  await call('POST', '/api/v1/auth/forgot', { body: { email: 'manu@test.dev' } });
  const code = sent.filter((m) => m.to === 'manu@test.dev').at(-1).text.match(/\b\d{6}\b/)[0];
  await call('POST', '/api/v1/auth/reset', { body: { email: 'manu@test.dev', code, password } });
  const manager = (await call('POST', '/api/v1/auth/login', { body: { email: 'manu@test.dev', password } })).body.token;
  assert.equal((await call('PATCH', `/api/v1/garages/${id}`, { token: manager, body: { name: 'Mine' } })).status, 403);
  const staff = (await call('GET', `/api/v1/garages/${id}/staff`, { token: owner })).body.staff;
  const ownerRow = staff.find((s) => s.role === 'owner');
  assert.equal((await call('DELETE', `/api/v1/garages/${id}/staff/${ownerRow.id}`, { token: owner })).status, 404);
});

test('vehicles belong to one customer', async () => {
  const mine = await signUp('v1');
  const theirs = await signUp('v2');
  const made = await call('POST', '/api/v1/vehicles', { token: mine, body: { plate: 'ab 12 cd 3456', type: 'sedan' } });
  assert.equal(made.status, 201);
  assert.equal(made.body.vehicle.plate, 'AB12CD3456');
  const id = made.body.vehicle.id;
  assert.equal((await call('POST', '/api/v1/vehicles', { token: theirs, body: { plate: 'AB12CD3456', type: 'sedan' } })).status, 409);
  assert.equal((await call('GET', '/api/v1/vehicles', { token: theirs })).body.vehicles.length, 0);
  assert.equal((await call('PATCH', `/api/v1/vehicles/${id}`, { token: theirs, body: { make: 'x' } })).status, 404);
  assert.equal((await call('DELETE', `/api/v1/vehicles/${id}`, { token: theirs })).status, 404);
  assert.equal((await call('DELETE', `/api/v1/vehicles/${id}`, { token: mine })).status, 204);
});

test('errors stay generic and unknown origins get no CORS access', async () => {
  const broken = await call('POST', '/api/v1/auth/login', { raw: '{"email":' });
  assert.equal(broken.status, 400);
  assert.doesNotMatch(broken.text, /at |Unexpected|node_modules/);
  assert.equal((await call('GET', '/api/v1/garages/not-an-id')).status, 404);
  const foreign = await call('GET', '/api/v1/garages', { headers: { origin: 'https://evil.example' } });
  assert.equal(foreign.headers.get('access-control-allow-origin'), null);
});

test('sign-in attempts are rate limited per account', async () => {
  const strict = createApp({ authLimit: 3 }).listen(0);
  const url = `http://127.0.0.1:${strict.address().port}/api/v1/auth/login`;
  const statuses = [];
  for (let i = 0; i < 5; i++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${i}` },
      body: JSON.stringify({ email: 'asha@test.dev', password: 'wrong-password' }),
    });
    statuses.push(res.status);
  }
  strict.close();
  assert.deepEqual(statuses, [401, 401, 401, 429, 429]);
});

// An approved garage with one service, plus its owner's token.
async function openGarage(name, kinds = ['car']) {
  const owner = await signUp(name);
  const made = await call('POST', '/api/v1/garages', { token: owner, body: { ...garageBody, name, vehicleKinds: kinds } });
  const { id, services } = made.body.garage;
  await mongoose.model('Garage').updateOne({ _id: id }, { status: 'approved' });
  return { owner, id, serviceId: services[0].id };
}
const addVehicle = async (token, plate, type = 'sedan') =>
  (await call('POST', '/api/v1/vehicles', { token, body: { plate, type } })).body.vehicle.id;
const tomorrow = () => new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

test('booking runs from requested to paid, one step at a time', async () => {
  const garage = await openGarage('flowgarage');
  const customer = await signUp('flowcustomer');
  const vehicleId = await addVehicle(customer, 'AB01AA0001');
  const body = { garageId: garage.id, vehicleId, serviceIds: [garage.serviceId], scheduledFor: tomorrow(), pricePaise: 1, status: 'paid' };

  const booked = await call('POST', '/api/v1/jobs', { token: customer, body });
  assert.equal(booked.status, 201);
  assert.equal(booked.body.job.status, 'requested');
  assert.equal(booked.body.job.pricePaise, 250000, 'price comes from the garage');
  assert.equal((await call('POST', '/api/v1/jobs', { token: customer, body })).status, 409, 'no double booking');

  const desk = `/api/v1/garages/${garage.id}/jobs`;
  const job = `${desk}/${booked.body.job.id}`;
  assert.equal((await call('POST', `${job}/finish`, { token: garage.owner })).status, 409, 'no skipping steps');
  assert.equal((await call('POST', `${job}/cash-paid`, { token: customer })).status, 404, 'customers cannot mark paid');
  for (const [action, status] of [['accept', 'accepted'], ['start', 'in_progress'], ['finish', 'done'], ['cash-paid', 'paid']]) {
    const res = await call('POST', `${job}/${action}`, { token: garage.owner });
    assert.equal(res.body.status, status, action);
  }
  assert.equal((await call('POST', `${job}/cash-paid`, { token: garage.owner })).status, 409);
  for (const action of ['__proto__', 'constructor', 'delete']) {
    assert.equal((await call('POST', `${job}/${action}`, { token: garage.owner })).status, 404, action);
  }

  const mine = await call('GET', '/api/v1/jobs', { token: customer });
  assert.equal(mine.body.jobs[0].status, 'paid');
  assert.equal(mine.body.jobs[0].garage.name, 'flowgarage');
  assert.equal(mine.body.jobs[0].vehicle.plate, 'AB01AA0001');
  assert.equal((await call('POST', '/api/v1/jobs', { token: customer, body })).status, 201, 'can book again once paid');
});

test('jobs stay with their own customer and garage', async () => {
  const garage = await openGarage('privategarage');
  const rival = await openGarage('rivalgarage');
  const customer = await signUp('privatecustomer');
  const stranger = await signUp('stranger');
  const vehicleId = await addVehicle(customer, 'AB01AA0002');
  const body = { garageId: garage.id, vehicleId, serviceIds: [garage.serviceId], scheduledFor: tomorrow() };

  assert.equal((await call('POST', '/api/v1/jobs', { token: stranger, body })).status, 404, "someone else's vehicle");
  const id = (await call('POST', '/api/v1/jobs', { token: customer, body })).body.job.id;

  assert.equal((await call('GET', '/api/v1/jobs', { token: stranger })).body.jobs.length, 0);
  assert.equal((await call('POST', `/api/v1/jobs/${id}/cancel`, { token: stranger })).status, 404);
  assert.equal((await call('GET', `/api/v1/garages/${garage.id}/jobs`, { token: rival.owner })).status, 404);
  assert.equal((await call('GET', `/api/v1/garages/${rival.id}/jobs`, { token: rival.owner })).body.jobs.length, 0);
  assert.equal((await call('POST', `/api/v1/garages/${rival.id}/jobs/${id}/accept`, { token: rival.owner })).status, 404);

  await call('POST', `/api/v1/garages/${garage.id}/jobs/${id}/accept`, { token: garage.owner });
  assert.equal((await call('POST', `/api/v1/jobs/${id}/cancel`, { token: customer })).status, 409, 'too late to cancel');
});

test('bookings are refused when they make no sense', async () => {
  const bikes = await openGarage('bikegarage', ['bike']);
  const customer = await signUp('fussy');
  const vehicleId = await addVehicle(customer, 'AB01AA0003', 'suv');
  const body = { garageId: bikes.id, vehicleId, serviceIds: [bikes.serviceId], scheduledFor: tomorrow() };
  const book = (change) => call('POST', '/api/v1/jobs', { token: customer, body: { ...body, ...change } });
  assert.equal((await book({})).status, 400, 'car at a bike garage');
  assert.equal((await book({ scheduledFor: '2020-01-01T10:00:00Z' })).status, 400);
  assert.equal((await book({ garageId: { $ne: null } })).status, 400);
  await mongoose.model('Garage').updateOne({ _id: bikes.id }, { status: 'pending' });
  assert.equal((await book({})).status, 404, 'unapproved garage');
});

test('a manager adds a walk-in, and the owner of the plate can still register it', async () => {
  const garage = await openGarage('walkgarage');
  const desk = `/api/v1/garages/${garage.id}/jobs`;
  const body = { name: 'Counter Customer', phone: '9876500000', plate: 'gj-01-aa-0004', type: 'hatch', serviceIds: [garage.serviceId] };
  const added = await call('POST', desk, { token: garage.owner, body });
  assert.equal(added.status, 201);
  assert.equal(added.body.job.status, 'accepted');
  const list = await call('GET', desk, { token: garage.owner });
  assert.equal(list.body.jobs[0].walkIn, true);
  assert.equal(list.body.jobs[0].customer.name, 'Counter Customer');

  const later = await signUp('laterowner');
  await addVehicle(later, 'AB01AA0004', 'hatch');
  assert.equal((await call('GET', '/api/v1/jobs', { token: later })).body.jobs.length, 0, 'walk-in history is not handed over');
});

test('online payment marks a job paid only with a valid Razorpay proof', async (t) => {
  const crypto = require('node:crypto');
  process.env.RAZORPAY_KEY_ID = 'rzp_test_fake';
  process.env.RAZORPAY_KEY_SECRET = 'fake-secret';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'fake-webhook-secret';
  const sign = (text, secret) => crypto.createHmac('sha256', secret).update(text).digest('hex');

  // Stands in for api.razorpay.com; everything else goes through.
  const real = globalThis.fetch;
  let amount;
  let status = 'captured';
  let orders = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (!String(url).startsWith('https://api.razorpay.com/')) return real(url, options);
    if (String(url).endsWith('/orders')) {
      amount = JSON.parse(options.body).amount;
      return Response.json({ id: `order_${++orders}` });
    }
    return Response.json({ order_id: `order_${orders}`, amount, status });
  });

  const garage = await openGarage('paygarage');
  const customer = await signUp('payer');
  const stranger = await signUp('notpayer');
  const vehicleId = await addVehicle(customer, 'AB01AA0005');
  const booking = { garageId: garage.id, vehicleId, serviceIds: [garage.serviceId], scheduledFor: tomorrow() };
  const id = (await call('POST', '/api/v1/jobs', { token: customer, body: booking })).body.job.id;
  const pay = `/api/v1/jobs/${id}/pay`;

  assert.equal((await call('POST', pay, { token: customer })).status, 409, 'not before the work is done');
  for (const action of ['accept', 'start', 'finish']) {
    await call('POST', `/api/v1/garages/${garage.id}/jobs/${id}/${action}`, { token: garage.owner });
  }
  assert.equal((await call('POST', pay, { token: stranger })).status, 404);
  const order = await call('POST', pay, { token: customer, body: { amount: 1 } });
  assert.equal(order.body.amount, 250000);
  assert.equal(amount, 250000);
  assert.doesNotMatch(order.text, /fake-secret/);
  assert.equal((await call('POST', pay, { token: customer })).body.orderId, order.body.orderId, 'one order per job');

  const confirm = (signature) => call('POST', `${pay}/confirm`, { token: customer, body: { paymentId: 'pay_1', signature } });
  const good = sign(`${order.body.orderId}|pay_1`, 'fake-secret');
  assert.equal((await confirm('0'.repeat(64))).status, 400);
  status = 'failed';
  assert.equal((await confirm(good)).status, 400, 'payment not captured');
  status = 'captured';

  const event = JSON.stringify({ event: 'order.paid', payload: { payment: { entity: { id: 'pay_1', order_id: order.body.orderId } } } });
  const hook = (signature) => call('POST', '/api/v1/payments/webhook', { raw: event, headers: { 'x-razorpay-signature': signature } });
  assert.equal((await hook('bad')).status, 400);
  assert.equal((await confirm(good)).status, 200);
  assert.equal((await hook(sign(event, 'fake-webhook-secret'))).status, 200, 'a repeat is harmless');
  const job = await mongoose.model('Job').findById(id);
  assert.equal(job.status, 'paid');
  assert.equal(job.paidBy, 'razorpay');

  process.env.RAZORPAY_KEY_ID = 'rzp_live_fake';
  const other = (await call('POST', '/api/v1/jobs', { token: customer, body: booking })).body.job.id;
  for (const action of ['accept', 'start', 'finish']) {
    await call('POST', `/api/v1/garages/${garage.id}/jobs/${other}/${action}`, { token: garage.owner });
  }
  assert.equal((await call('POST', `/api/v1/jobs/${other}/pay`, { token: customer })).status, 503, 'live keys are refused');
});

test('the demo signs in with one click, stays in its own corner and resets safely', async () => {
  const demo = require('../src/lib/demo');
  const Job = require('../src/models/job');
  const Vehicle = require('../src/models/vehicle');
  const Garage = require('../src/models/garage');
  const enter = async (role) => (await call('POST', '/api/v1/auth/demo', { body: { role } })).body.token;

  assert.equal((await call('POST', '/api/v1/auth/demo', { body: { role: 'admin' } })).status, 400);
  const [customer, owner] = await Promise.all([enter('customer'), enter('owner')]);
  assert.ok(customer && owner);
  assert.equal(await Garage.countDocuments({ demo: true }), 3);
  const me = (await call('GET', '/api/v1/auth/me', { token: owner })).body;
  assert.equal(me.user.demo, true);
  assert.equal(me.user.isAdmin, false);
  assert.equal(me.garages.length, 3);
  const shree = 'de0000000000000000000010';
  assert.equal((await call('GET', `/api/v1/garages/${shree}/jobs`, { token: owner })).body.jobs.length, 5);
  assert.equal((await call('GET', '/api/v1/jobs', { token: customer })).body.jobs.length, 4);

  // A real owner and customer, to prove the demo cannot reach them.
  const real = await signUp('realowner');
  const garage = (await call('POST', '/api/v1/garages', { token: real, body: garageBody })).body.garage;
  await Garage.updateOne({ _id: garage.id }, { status: 'approved' });
  const person = await signUp('realperson');
  const car = (await call('POST', '/api/v1/vehicles', { token: person, body: { plate: 'AB12CD3456', type: 'hatch' } })).body.vehicle;
  const scheduledFor = new Date(Date.now() + 86400000).toISOString();
  const book = (token, garageId, vehicleId, serviceId) =>
    call('POST', '/api/v1/jobs', { token, body: { garageId, vehicleId, serviceIds: [serviceId], scheduledFor } });
  assert.equal((await book(person, garage.id, car.id, garage.services[0].id)).status, 201);
  assert.equal((await book(person, shree, car.id, 'de0000000000000000000011')).status, 403, 'every demo visitor can see that desk');
  assert.equal((await call('PATCH', `/api/v1/garages/${shree}`, { token: owner, body: { name: 'Renamed' } })).status, 403);
  assert.equal((await call('PATCH', '/api/v1/auth/me', { token: customer, body: { name: 'Renamed' } })).status, 403);

  const mine = (await call('GET', '/api/v1/vehicles', { token: customer })).body.vehicles.find((x) => x.type === 'hatch');
  assert.equal((await book(customer, garage.id, mine.id, garage.services[0].id)).status, 403);
  assert.equal((await call('POST', '/api/v1/garages', { token: owner, body: garageBody })).status, 403);
  const staff = { name: 'Mallory', email: 'mallory@test.dev' };
  assert.equal((await call('POST', `/api/v1/garages/${shree}/staff`, { token: owner, body: staff })).status, 403);
  const demoStaff = { name: 'Demo', email: demo.USERS.owner.email };
  assert.equal((await call('POST', `/api/v1/garages/${garage.id}/staff`, { token: real, body: demoStaff })).status, 400);
  assert.equal((await call('PUT', '/api/v1/auth/password', { token: owner, body: { current: 'x', password: 'another-pass-9' } })).status, 403);
  assert.equal((await call('POST', '/api/v1/auth/register', { body: { name: 'x', email: demo.USERS.owner.email, password } })).status, 400);
  assert.equal((await call('POST', '/api/v1/vehicles', { token: person, body: { plate: 'AB12DEM9999', type: 'hatch' } })).status, 400);

  // A day later, everything demo goes back to the start and real records are untouched.
  await mongoose.connection.collection('demostates').updateOne({ _id: 'demo' }, { $set: { seededAt: new Date(0) } });
  await demo.ensure();
  assert.equal((await call('GET', '/api/v1/auth/me', { token: customer })).status, 401);
  assert.equal(await Job.countDocuments({ garageId: shree }), 5);
  assert.equal(await Job.countDocuments({ garageId: garage.id }), 1);
  assert.equal((await call('GET', '/api/v1/vehicles', { token: person })).body.vehicles.length, 1);
  assert.equal(await Vehicle.countDocuments({ plate: /^AB12DEM/ }), 5);
  assert.equal((await call('GET', `/api/v1/garages/${garage.id}/jobs`, { token: real })).status, 200);
});

test('a service carries the part it is for, and defaults to other', async () => {
  const owner = await signUp('partsowner');
  const make = (services) => call('POST', '/api/v1/garages', { token: owner, body: { ...garageBody, services } });
  assert.equal((await make([{ name: 'Pads', pricePaise: 100, category: 'wings' }])).status, 400);
  const res = await make([{ name: 'Pads', pricePaise: 100, category: 'brakes' }, { name: 'Misc', pricePaise: 100 }]);
  assert.equal(res.status, 201);
  assert.deepEqual(res.body.garage.services.map((s) => s.category), ['brakes', 'other']);
});

const jpeg = (bytes = 200) => `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(bytes, 7)]).toString('base64')}`;

test('extra work is only charged once the customer says yes', async () => {
  const garage = await openGarage('extragarage');
  const rival = await openGarage('extrarival');
  const customer = await signUp('extracustomer');
  const stranger = await signUp('extrastranger');
  const vehicleId = await addVehicle(customer, 'AB01AA0090');
  const id = (await call('POST', '/api/v1/jobs', { token: customer, body: { garageId: garage.id, vehicleId, serviceIds: [garage.serviceId], scheduledFor: tomorrow() } })).body.job.id;
  const job = `/api/v1/garages/${garage.id}/jobs/${id}`;
  const ask = (body, token = garage.owner) => call('POST', `${job}/extras`, { token, body });
  const pads = { title: 'Brake pads worn', pricePaise: 180000, photo: jpeg() };

  assert.equal((await ask(pads)).status, 409, 'not before work starts');
  await call('POST', `${job}/accept`, { token: garage.owner });
  await call('POST', `${job}/start`, { token: garage.owner });
  for (const change of [{ photo: 'data:image/svg+xml;base64,PHN2Zz4=' }, { photo: `data:image/jpeg;base64,${Buffer.from('not a jpeg').toString('base64')}` }, { photo: jpeg(260 * 1024) }, { pricePaise: 0 }, { title: '' }]) {
    assert.equal((await ask({ ...pads, ...change })).status, 400, Object.keys(change)[0]);
  }
  assert.equal((await ask(pads, rival.owner)).status, 404);
  assert.equal((await ask(pads, customer)).status, 404);
  const first = (await ask({ ...pads, photo: jpeg(100 * 1024) })).body.id;
  const second = (await ask({ title: 'New wipers', pricePaise: 40000 })).body.id;

  assert.equal((await call('POST', `${job}/finish`, { token: garage.owner })).status, 409, 'waits for an answer');
  const answer = (extra, how, token = customer) => call('POST', `/api/v1/jobs/${id}/extras/${extra}/${how}`, { token });
  assert.equal((await answer(first, 'approve', stranger)).status, 404);
  assert.equal((await call('POST', `${job}/extras/${first}/approve`, { token: garage.owner })).status, 404, 'a garage cannot say yes for a customer');
  assert.match((await call('GET', `/api/v1/jobs/${id}/extras/${first}/photo`, { token: customer })).body.photo, /^data:image\/jpeg;base64,/);
  assert.equal((await call('GET', `/api/v1/jobs/${id}/extras/${first}/photo`, { token: stranger })).status, 404);

  const yes = await answer(first, 'approve'); assert.equal(yes.body.status, 'approved', yes.text);
  assert.equal((await answer(first, 'decline')).status, 409, 'answered once');
  assert.equal((await call('POST', `${job}/extras/${first}/withdraw`, { token: garage.owner })).status, 409);
  assert.equal((await answer(second, 'decline')).body.status, 'declined');
  assert.equal((await call('POST', `${job}/finish`, { token: garage.owner })).body.status, 'done');

  const mine = (await call('GET', '/api/v1/jobs', { token: customer })).body.jobs[0];
  assert.equal(mine.pricePaise, 250000);
  assert.equal(mine.totalPaise, 430000, 'only the approved extra is added');
  assert.deepEqual(mine.timeline.map((t) => t.kind), ['requested', 'accepted', 'in_progress', 'extra_asked', 'extra_asked', 'extra_approved', 'extra_declined', 'done']);
});

test('the desk records a walk-in answer and can withdraw a request', async () => {
  const garage = await openGarage('walkextra');
  const desk = `/api/v1/garages/${garage.id}/jobs`;
  const made = await call('POST', desk, { token: garage.owner, body: { name: 'Meera', phone: '9876500000', plate: 'AB01AA0091', type: 'hatch', serviceIds: [garage.serviceId] } });
  const job = `${desk}/${made.body.job.id}`;
  await call('POST', `${job}/start`, { token: garage.owner });
  const ask = async () => (await call('POST', `${job}/extras`, { token: garage.owner, body: { title: 'Coolant', pricePaise: 30000 } })).body.id;
  assert.equal((await call('POST', `${job}/extras/${await ask()}/approve`, { token: garage.owner })).body.status, 'approved');
  assert.equal((await call('POST', `${job}/extras/${await ask()}/withdraw`, { token: garage.owner })).body.status, 'withdrawn');
  const listed = (await call('GET', desk, { token: garage.owner })).body.jobs[0];
  assert.equal(listed.totalPaise, 280000);
  assert.equal(listed.extras.length, 1, 'withdrawn requests are not listed');
});

test('a paid visit can be rated once, and shows in history with the next service date', async () => {
  const garage = await openGarage('rategarage');
  const customer = await signUp('ratecustomer');
  const stranger = await signUp('ratestranger');
  const vehicleId = await addVehicle(customer, 'AB01AA0092');
  const id = (await call('POST', '/api/v1/jobs', { token: customer, body: { garageId: garage.id, vehicleId, serviceIds: [garage.serviceId], scheduledFor: tomorrow() } })).body.job.id;
  const rate = (stars, token = customer) => call('POST', `/api/v1/jobs/${id}/rate`, { token, body: { stars } });
  const listed = async () => (await call('GET', '/api/v1/garages')).body.garages.find((g) => g.id === garage.id);

  assert.equal((await rate(5)).status, 409, 'not before paying');
  for (const action of ['accept', 'start', 'finish', 'cash-paid']) await call('POST', `/api/v1/garages/${garage.id}/jobs/${id}/${action}`, { token: garage.owner });
  for (const stars of [0, 6, 4.5, '5', { $gt: 0 }]) assert.equal((await rate(stars)).status, 400, JSON.stringify(stars));
  assert.equal((await rate(5, stranger)).status, 404);
  assert.equal((await listed()).rating, null);
  assert.equal((await rate(4)).body.rating, 4);
  assert.equal((await rate(1)).status, 409, 'once only');
  assert.deepEqual((await listed()).rating, { average: 4, count: 1 });

  const [vehicle] = (await call('GET', '/api/v1/vehicles', { token: customer })).body.vehicles;
  assert.equal(vehicle.history.length, 1);
  assert.equal(vehicle.history[0].totalPaise, 250000);
  // This garage's service has no category, so it does not count as a full service.
  assert.equal(vehicle.nextServiceDue, null);
});

test('an engine service sets the next service date, and staff cannot rate their own garage', async () => {
  const garage = await openGarage('duegarage');
  await call('PATCH', `/api/v1/garages/${garage.id}`, { token: garage.owner, body: { services: [{ name: 'Full service', pricePaise: 100000, category: 'engine' }] } });
  const serviceId = (await call('GET', `/api/v1/garages/${garage.id}`)).body.garage.services[0].id;
  const vehicleId = await addVehicle(garage.owner, 'AB01AA0093');
  const when = tomorrow();
  const id = (await call('POST', '/api/v1/jobs', { token: garage.owner, body: { garageId: garage.id, vehicleId, serviceIds: [serviceId], scheduledFor: when } })).body.job.id;
  for (const action of ['accept', 'start', 'finish', 'cash-paid']) await call('POST', `/api/v1/garages/${garage.id}/jobs/${id}/${action}`, { token: garage.owner });
  assert.equal((await call('POST', `/api/v1/jobs/${id}/rate`, { token: garage.owner, body: { stars: 5 } })).status, 403);
  const [vehicle] = (await call('GET', '/api/v1/vehicles', { token: garage.owner })).body.vehicles;
  const due = new Date(when);
  due.setMonth(due.getMonth() + 6);
  assert.equal(vehicle.nextServiceDue, due.toISOString());
});

const mailTo = (email) => sent.filter((m) => m.to === email);
const until = async (check) => { for (let i = 0; i < 50 && !check(); i++) await new Promise((r) => setTimeout(r, 40)); assert.ok(check()); };

test('a booking needs a phone number, and both sides are told what happens', async () => {
  const garage = await openGarage('tellgarage');
  const { token } = (await call('POST', '/api/v1/auth/register', { body: { name: 'Tell', email: 'tell@test.dev', password } })).body;
  const vehicleId = await addVehicle(token, 'AB01AA0091');
  const body = { garageId: garage.id, vehicleId, serviceIds: [garage.serviceId], scheduledFor: tomorrow() };
  assert.equal((await call('POST', '/api/v1/jobs', { token, body })).status, 400);
  await call('PATCH', '/api/v1/auth/me', { token, body: { phone: '98765 00009' } });
  const { id } = (await call('POST', '/api/v1/jobs', { token, body })).body.job;
  await until(() => mailTo('tellgarage@test.dev').some((m) => /New booking/.test(m.subject)));

  const declined = await call('POST', `/api/v1/garages/${garage.id}/jobs/${id}/cancel`, { token: garage.owner, body: { reason: 'Fully booked that day' } });
  assert.equal(declined.body.status, 'cancelled');
  const [job] = (await call('GET', '/api/v1/jobs', { token })).body.jobs;
  assert.equal(job.cancelledBy, 'garage');
  assert.equal(job.cancelReason, 'Fully booked that day');
  await until(() => mailTo('tell@test.dev').some((m) => /Fully booked that day/.test(m.text)));

  const again = (await call('POST', '/api/v1/jobs', { token, body })).body.job.id;
  await call('POST', `/api/v1/jobs/${again}/cancel`, { token });
  assert.equal((await call('GET', '/api/v1/jobs', { token })).body.jobs[0].cancelledBy, 'customer');
  await until(() => mailTo('tellgarage@test.dev').some((m) => /cancelled/.test(m.subject)));
});

test('an approved garage keeps its old name until an admin agrees to the new one', async () => {
  const owner = await signUp('nameowner');
  const admin = await signUp('nameadmin');
  await User.updateOne({ email: 'nameadmin@test.dev' }, { isAdmin: true });
  const { id } = (await call('POST', '/api/v1/garages', { token: owner, body: { ...garageBody, name: 'First Name' } })).body.garage;
  const waiting = (await call('GET', '/api/v1/admin/garages', { token: admin })).body.garages.find((g) => g.id === id);
  assert.equal(waiting.owner.email, 'nameowner@test.dev');
  assert.equal(waiting.services[0].name, 'General service');
  const decide = (status) => call('PATCH', `/api/v1/admin/garages/${id}`, { token: admin, body: { status } });
  const save = (change) => call('PATCH', `/api/v1/garages/${id}`, { token: owner, body: change });
  const shown = async () => (await call('GET', `/api/v1/garages/${id}`)).body.garage?.name;

  await decide('rejected');
  await until(() => mailTo('nameowner@test.dev').some((m) => /not approved/.test(m.subject)));
  assert.equal((await save({ area: 'Other Area' })).body.garage.status, 'pending', 'saving sends it for another look');
  await decide('approved');
  await until(() => mailTo('nameowner@test.dev').some((m) => /live/.test(m.subject)));

  assert.equal((await save({ name: 'Second Name' })).body.garage.nextName, 'Second Name');
  assert.equal(await shown(), 'First Name');
  assert.ok((await call('GET', '/api/v1/admin/garages', { token: admin })).body.garages.some((g) => g.id === id));
  await decide('rejected');
  assert.equal(await shown(), 'First Name', 'only the new name was turned down');
  await save({ name: 'Third Name' });
  await decide('approved');
  assert.equal(await shown(), 'Third Name');
});

test('prices start at one rupee and messages name the field on the screen', async () => {
  const owner = await signUp('priceowner');
  const free = await call('POST', '/api/v1/garages', { token: owner, body: { ...garageBody, services: [{ name: 'Check', pricePaise: 0 }] } });
  assert.equal(free.status, 400);
  assert.match(free.body.message, /^Price must be/);
  assert.equal((await call('POST', '/api/v1/vehicles', { token: owner, body: { plate: 'A', type: 'hatch' } })).body.message, 'Enter the full vehicle number, like AB 12 CD 3456');
});

test('several services make one job with one total', async () => {
  const owner = await signUp('manyowner');
  const services = [{ name: 'Foam wash', pricePaise: 40000, category: 'paint' }, { name: 'Oil change', pricePaise: 120000, category: 'engine' }, { name: 'Alignment', pricePaise: 70000, category: 'tyres' }];
  const garage = (await call('POST', '/api/v1/garages', { token: owner, body: { ...garageBody, services } })).body.garage;
  await mongoose.model('Garage').updateOne({ _id: garage.id }, { status: 'approved' });
  const customer = await signUp('manycustomer');
  const vehicleId = await addVehicle(customer, 'AB01AA0095');
  const ids = garage.services.map((x) => x.id);
  const book = (serviceIds) => call('POST', '/api/v1/jobs', { token: customer, body: { garageId: garage.id, vehicleId, serviceIds, scheduledFor: tomorrow() } });
  assert.equal((await book([])).status, 400);
  assert.equal((await book('x')).status, 400);
  assert.equal((await book([ids[0], 'de0000000000000000000099'])).status, 404, 'one unknown service refuses the lot');
  const made = await book([...ids, ids[0]]);
  assert.equal(made.status, 201);
  assert.equal(made.body.job.pricePaise, 230000, 'the same service twice counts once');
  assert.equal(made.body.job.service, 'Foam wash, Oil change and Alignment');
  const [job] = (await call('GET', `/api/v1/garages/${garage.id}/jobs`, { token: owner })).body.jobs;
  assert.deepEqual(job.services.map((x) => x.name), ['Foam wash', 'Oil change', 'Alignment']);
  for (const step of ['accept', 'start', 'finish']) await call('POST', `/api/v1/garages/${garage.id}/jobs/${made.body.job.id}/${step}`, { token: owner });
  const [vehicle] = (await call('GET', '/api/v1/vehicles', { token: customer })).body.vehicles;
  assert.ok(vehicle.nextServiceDue, 'the engine service sets the reminder');
});

test('emails show what people typed as plain words, never as page code', () => {
  const { render } = require('../src/lib/email');
  const evil = '<img src=x onerror=alert(1)>"&';
  const { html, text } = render({ title: evil, lines: [evil], vehicle: evil, rows: [[evil, evil]], note: evil, button: { label: evil, path: '/desk' } });
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x/);
  assert.match(text, /\/desk/);
});
