const { Schema, model } = require('mongoose');

const BODY_TYPES = ['hatch', 'suv', 'sedan', 'bike'];

const vehicleSchema = new Schema(
  {
    plate: { type: String, required: true, unique: true },
    type: { type: String, enum: BODY_TYPES, required: true },
    make: { type: String, default: '' },
    model: { type: String, default: '' },
    // Empty for a walk-in a manager added by hand.
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  },
  { timestamps: true },
);

vehicleSchema.methods.toPublic = function toPublic() {
  return { id: this.id, plate: this.plate, type: this.type, make: this.make, model: this.get('model') };
};

module.exports = model('Vehicle', vehicleSchema);
module.exports.BODY_TYPES = BODY_TYPES;
