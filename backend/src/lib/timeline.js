// One dated line for each thing that happens to a job. `text` is only set for extra work.
const event = (kind, text) => ({ kind, at: new Date(), ...(text && { text }) });

// What the job costs: the booked service plus the extras the customer said yes to.
const total = (job) => (job.extras ?? []).reduce((sum, e) => sum + (e.status === 'approved' ? e.pricePaise : 0), job.pricePaise);

module.exports = { event, total };
