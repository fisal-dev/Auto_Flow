// Usage: node scripts/make-admin.js someone@example.com
// Makes an existing account an admin. There is deliberately no web route for this.
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../src/models/user');

(async () => {
  const email = String(process.argv[2] || '').toLowerCase();
  if (!email) throw new Error('Give the account email');
  await mongoose.connect(process.env.MONGODB_URI);
  const { matchedCount } = await User.updateOne({ email }, { isAdmin: true });
  console.log(matchedCount ? `${email} is now an admin` : `No account for ${email}. Sign up first.`);
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
