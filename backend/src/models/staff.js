const { Schema, model } = require('mongoose');

const staffSchema = new Schema(
  {
    garageId: { type: Schema.Types.ObjectId, ref: 'Garage', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    role: { type: String, enum: ['owner', 'manager'], required: true },
  },
  { timestamps: true },
);
staffSchema.index({ garageId: 1, userId: 1 }, { unique: true });

module.exports = model('Staff', staffSchema);
