// Extra work found during a service: the garage asks, the customer answers, and only a yes is charged.
const { Types } = require('mongoose');
const Job = require('../models/job');
const Photo = require('../models/photo');
const { HttpError } = require('./http');
const v = require('./validate');
const { event } = require('./timeline');
const notify = require('./notify');

const MAX_EXTRAS = 10;
const MAX_PHOTO = 250 * 1024;

/** A small JPEG sent as a data URL; anything else is refused. */
const photo = (value) => {
  const match = typeof value === 'string' && /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  const data = match ? Buffer.from(match[1], 'base64') : null;
  if (!data || data.length > MAX_PHOTO || data.readUInt16BE(0) !== 0xffd8) throw new HttpError(400, 'The photo must be a JPEG under 250 KB');
  return data;
};

async function changed(result, filter) {
  if (result.modifiedCount === 1) return;
  if (!(await Job.exists(filter))) throw new HttpError(404, 'We couldn’t find this job. Refresh the page and try again.');
  throw new HttpError(409, 'This job has already moved on. Refresh to see it.');
}

async function add(filter, body, { demo }) {
  const data = v.pick(body, { title: v.text({ max: 80 }), pricePaise: v.money }, { photo });
  // Every demo visitor shares one account, so their pictures are never stored and shown to others.
  if (demo && data.photo) throw new HttpError(403, 'Photos are turned off in the demo. Send the request without one.');
  const job = await Job.findOne(filter);
  if (!job) throw new HttpError(404, 'We couldn’t find this job. Refresh the page and try again.');
  const extra = { _id: new Types.ObjectId(), title: data.title, pricePaise: data.pricePaise, hasPhoto: !!data.photo };
  if (data.photo) await Photo.create({ _id: extra._id, jobId: job._id, data: data.photo });
  const result = await Job.updateOne(
    // Only while the work is going on, and never past the limit.
    { ...filter, status: 'in_progress', [`extras.${MAX_EXTRAS - 1}`]: { $exists: false } },
    { $push: { extras: extra, timeline: event('extra_asked', extra.title) } },
  );
  if (result.modifiedCount !== 1 && data.photo) await Photo.deleteOne({ _id: extra._id });
  await changed(result, filter);
  notify.asked(filter, extra.title, extra.pricePaise);
  return extra._id.toString();
}

const ANSWERS = { approve: ['approved', 'extra_approved'], decline: ['declined', 'extra_declined'], withdraw: ['withdrawn', 'extra_withdrawn'] };

/** Answers a waiting request. The check and the change are one step, so it can only be answered once. */
async function answer(filter, extraId, action) {
  const [status, kind] = ANSWERS[action];
  const id = new Types.ObjectId(v.id(extraId));
  const job = await Job.findOne(filter);
  const at = job ? job.extras.findIndex((e) => e._id.equals(id)) : -1;
  if (at < 0) throw new HttpError(404, 'We couldn’t find this job. Refresh the page and try again.');
  // Requests are only ever added, so each keeps its place in the list.
  const result = await Job.updateOne(
    { ...filter, status: 'in_progress', [`extras.${at}._id`]: id, [`extras.${at}.status`]: 'pending' },
    { $set: { [`extras.${at}.status`]: status }, $push: { timeline: event(kind, job.extras[at].title) } },
  );
  await changed(result, filter);
  return status;
}

async function picture(filter, extraId) {
  const id = v.id(extraId);
  const job = await Job.findOne(filter);
  const found = job?.extras.id(id) && (await Photo.findOne({ _id: id, jobId: job._id }));
  if (!found) throw new HttpError(404, 'We couldn’t find this job. Refresh the page and try again.');
  return `data:image/jpeg;base64,${found.data.toString('base64')}`;
}

module.exports = { add, answer, picture };
