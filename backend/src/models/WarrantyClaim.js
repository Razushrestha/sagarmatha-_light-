const mongoose = require('mongoose');
const { applyTenantPlugin } = require('./plugins/tenantPlugin');

const CLAIM_STATUSES = [
  'opened',
  'sent_to_supplier',
  'approved',
  'replaced',
  'repaired',
  'rejected',
  'closed',
];

const warrantyClaimSchema = new mongoose.Schema({
  claimNumber: { type: String, required: true, trim: true },
  serialUnit: { type: mongoose.Schema.Types.ObjectId, ref: 'SerialUnit', required: true },
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  sale: { type: mongoose.Schema.Types.ObjectId, ref: 'Sale' },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer' },
  supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier' },
  issueDescription: { type: String, required: true, trim: true },
  status: {
    type: String,
    enum: CLAIM_STATUSES,
    default: 'opened',
  },
  replacementSerialUnit: { type: mongoose.Schema.Types.ObjectId, ref: 'SerialUnit' },
  sentAt: { type: Date },
  resolvedAt: { type: Date },
  notes: { type: String, trim: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

applyTenantPlugin(warrantyClaimSchema, { uniqueFields: ['claimNumber'] });
warrantyClaimSchema.index({ tenantId: 1, status: 1, createdAt: -1 });
warrantyClaimSchema.index({ tenantId: 1, serialUnit: 1 });
warrantyClaimSchema.index({ tenantId: 1, supplier: 1, status: 1 });

warrantyClaimSchema.statics.STATUSES = CLAIM_STATUSES;

module.exports = mongoose.model('WarrantyClaim', warrantyClaimSchema);
