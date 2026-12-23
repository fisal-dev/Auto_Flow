const { Schema, model } = require('mongoose');

const VEHICLE_KINDS = ['car', 'bike'];
// The part of the vehicle a service is for, so people can find garages by tapping that part.
const CATEGORIES = ['engine', 'tyres', 'brakes', 'interior', 'rear', 'paint', 'other'];

const garageSchema = new Schema(
  {
    name: { type: String, required: true },
    // A new name for an approved garage, shown once an admin agrees.
    nextName: String,
    // Demo garages have neither, so the site names no place of its own.
    area: { type: String, default: '', required() { return !this.demo; } },
    address: { type: String, default: '', required() { return !this.demo; } },
    // Empty for the demo garages, which nobody can call.
    phone: { type: String, default: '' },
    vehicleKinds: [{ type: String, enum: VEHICLE_KINDS }],
    services: [{
      name: { type: String, required: true },
      pricePaise: { type: Number, required: true, min: 0 },
      category: { type: String, enum: CATEGORIES, default: 'other' },
    }],
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
    demo: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

garageSchema.methods.toPublic = function toPublic() {
  const { id, name, area, address, phone, vehicleKinds } = this;
  const services = this.services.map((s) => ({ id: s.id, name: s.name, pricePaise: s.pricePaise, category: s.category || 'other' }));
  return { id, name, area, address, phone, vehicleKinds, services, demo: this.demo };
};

module.exports = model('Garage', garageSchema);
module.exports.VEHICLE_KINDS = VEHICLE_KINDS;
module.exports.CATEGORIES = CATEGORIES;
