const { Schema, model } = require('mongoose');

const STATUSES = ['requested', 'accepted', 'in_progress', 'done', 'paid', 'cancelled'];

const extraSchema = new Schema({
  title: { type: String, required: true },
  pricePaise: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ['pending', 'approved', 'declined', 'withdrawn'], default: 'pending' },
  hasPhoto: { type: Boolean, default: false },
});

const jobSchema = new Schema(
  {
    garageId: { type: Schema.Types.ObjectId, ref: 'Garage', required: true },
    vehicleId: { type: Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    // Empty when a manager added the job for someone without an account.
    customerId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    walkIn: { name: String, phone: String },
    // Every service booked, with its price that day. `service`, `category` and `pricePaise` sum them up.
    services: [{ _id: false, name: String, pricePaise: Number, category: String }],
    service: { type: String, required: true },
    // Copied from the service, so reminders know which visits were a full service.
    category: String,
    pricePaise: { type: Number, required: true, min: 0 },
    scheduledFor: { type: Date, required: true },
    status: { type: String, enum: STATUSES, default: 'requested' },
    // Who called it off, and what the garage said about it.
    cancelledBy: { type: String, enum: ['garage', 'customer'] },
    cancelReason: String,
    paidAt: Date,
    paidBy: { type: String, enum: ['cash', 'razorpay'] },
    // The customer's stars for this visit, given once after paying.
    rating: { type: Number, min: 1, max: 5 },
    orderId: { type: String, index: true },
    paymentId: String,
    extras: [extraSchema],
    timeline: [{ _id: false, kind: String, text: String, at: Date }],
    // Set while the job is open, so a vehicle has one open job per garage.
    openKey: { type: String, unique: true, sparse: true },
  },
  { timestamps: true },
);
jobSchema.index({ garageId: 1, status: 1, scheduledFor: 1 });
jobSchema.index({ customerId: 1, createdAt: -1 });
jobSchema.index({ vehicleId: 1, createdAt: -1 });

module.exports = model('Job', jobSchema);
module.exports.STATUSES = STATUSES;
