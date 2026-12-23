const { Schema, model } = require('mongoose');

// Kept apart from jobs, so listing jobs never drags the pictures along. The id is the extra's id.
const photoSchema = new Schema({ jobId: { type: Schema.Types.ObjectId, ref: 'Job', required: true, index: true }, data: { type: Buffer, required: true } });

module.exports = model('Photo', photoSchema);
