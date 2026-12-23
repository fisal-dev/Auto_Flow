const { Schema, model } = require('mongoose');

const userSchema = new Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    phone: { type: String, default: '' },
    passwordHash: { type: String, required: true, select: false },
    isAdmin: { type: Boolean, default: false },
    // The shared "Try the demo" accounts.
    demo: { type: Boolean, default: false },
    resetHash: { type: String, select: false },
    resetExpires: { type: Date, select: false },
    resetAttempts: { type: Number, default: 0, select: false },
  },
  { timestamps: true },
);

// The only user fields that ever leave the server.
userSchema.methods.toPublic = function toPublic() {
  return { id: this.id, name: this.name, email: this.email, phone: this.phone, isAdmin: this.isAdmin, demo: this.demo };
};

module.exports = model('User', userSchema);
