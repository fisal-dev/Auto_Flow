const mongoose = require('mongoose');
const { HttpError } = require('./http');

// What people call each field, so a message makes sense on the screen it appears on.
const LABELS = {
  name: 'Name', email: 'Email', phone: 'Phone number', password: 'Password', current: 'Current password', plate: 'Vehicle number', area: 'Area', address: 'Address',
  title: 'What needs doing', pricePaise: 'Price', price: 'Price', services: 'Services', serviceIds: 'Services', vehicleKinds: 'Vehicles you work on', scheduledFor: 'Date', reason: 'Reason', photo: 'Photo', code: 'Code', type: 'Vehicle type',
};
const label = (name) => (Object.hasOwn(LABELS, name) ? LABELS[name] : name);
const bad = (message) => {
  throw new HttpError(400, message);
};

// Each rule takes (value, field name) and returns the clean value.
const text =
  ({ min = 1, max = 120 } = {}) =>
  (value, name) => {
    if (typeof value !== 'string') bad(`${label(name)} must be text`);
    const clean = value.trim();
    if (clean.length < min || clean.length > max) bad(min === max ? `${label(name)} must be ${max} characters` : clean ? `${label(name)} must be ${min} to ${max} characters` : `${label(name)} is required`);
    return clean;
  };

const email = (value, name) => {
  const clean = text({ max: 254 })(value, name).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) bad('Enter a valid email address');
  return clean;
};

// A password being checked, not set: taken exactly as typed.
const secret = (value, name) => {
  if (typeof value !== 'string' || !value || value.length > 200) bad(`${label(name)} is required`);
  return value;
};

// bcrypt only reads the first 72 bytes.
const password = (value, name) => {
  if (typeof value !== 'string' || value.length < 8 || Buffer.byteLength(value) > 72) {
    bad(`${label(name)} must be 8 to 72 characters`);
  }
  return value;
};

const phone = (value, name) => {
  const clean = text({ max: 20 })(value, name).replace(/[\s-]/g, '');
  if (!/^\+?\d{10,13}$/.test(clean)) bad('Enter a 10-digit phone number');
  return clean;
};

const plate = (value, name) => {
  const clean = text({ max: 20 })(value, name).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length < 4 || clean.length > 12) bad('Enter the full vehicle number, like AB 12 CD 3456');
  return clean;
};

const oneOf = (options) => (value, name) => {
  if (!options.includes(value)) bad(`${label(name)} must be one of: ${options.join(', ')}`);
  return value;
};

const listOf =
  (rule, { max = 20 } = {}) =>
  (value, name) => {
    if (!Array.isArray(value) || value.length > max) bad(`${label(name)} must be a list of up to ${max}`);
    return value.map((item) => rule(item, name));
  };

// At least ₹1, the least an online payment can be.
const money = (value, name) => {
  if (!Number.isInteger(value) || value < 100 || value > 10_000_000) bad(`${label(name)} must be between ₹1 and ₹1,00,000`);
  return value;
};

const objectId = (value, name) => {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) bad(`${label(name)} is invalid`);
  return value;
};

// A booking time: from now up to 60 days ahead.
const futureDate = (value, name) => {
  const date = new Date(typeof value === 'string' ? value : NaN);
  if (Number.isNaN(date.getTime())) bad(`${label(name)} is not valid`);
  if (date < new Date() || date > new Date(Date.now() + 60 * 24 * 60 * 60 * 1000)) bad('Pick a time within the next 60 days');
  return date;
};

// One or more different items, as ids.
const ids = (value, name) => {
  const list = listOf(objectId, { max: 10 })(value, name);
  if (!list.length) bad(`Choose at least one ${name === 'serviceIds' ? 'service' : name}`);
  return [...new Set(list)];
};

const shape = (rules, optional) => (value, name) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) bad(`${label(name)} is invalid`);
  return pick(value, rules, optional);
};

// Returns only the fields named in `required` and `optional`; everything else is dropped.
function pick(source, required, optional = {}) {
  const body = source && typeof source === 'object' ? source : {};
  const out = {};
  for (const [name, rule] of Object.entries(required)) {
    if (body[name] === undefined) bad(`${label(name)} is required`);
    out[name] = rule(body[name], name);
  }
  for (const [name, rule] of Object.entries(optional)) {
    if (body[name] !== undefined) out[name] = rule(body[name], name);
  }
  return out;
}

const id = (value) => {
  if (!mongoose.isValidObjectId(value)) throw new HttpError(404, 'We couldn’t find that. It may have been removed. Refresh the page.');
  return value;
};

module.exports = { pick, text, email, secret, password, phone, plate, oneOf, listOf, money, shape, objectId, ids, futureDate, id };
