const mongoose = require('mongoose');
const { applyTenantPlugin } = require('./plugins/tenantPlugin');

const REPAIR_STATUSES = [
  'received',
  'diagnosed',
  'approved',
  'in_progress',
  'ready',
  'delivered',
  'cancelled',
];

const repairPartSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  productName: { type: String, required: true, trim: true },
  sku: { type: String, trim: true },
  quantity: { type: Number, required: true, min: 0.01 },
  unitCost: { type: Number, default: 0 },
  unitPrice: { type: Number, default: 0 },
  subtotal: { type: Number, default: 0 },
  issuedAt: { type: Date, default: Date.now },
  issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
});

const repairJobSchema = new mongoose.Schema({
  jobNumber: { type: String, required: true, trim: true },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer' },
  customerName: { type: String, required: true, trim: true },
  customerPhone: { type: String, trim: true },
  serialUnit: { type: mongoose.Schema.Types.ObjectId, ref: 'SerialUnit' },
  instrumentName: { type: String, required: true, trim: true },
  brand: { type: String, trim: true },
  model: { type: String, trim: true },
  serialText: { type: String, trim: true },
  problemDescription: { type: String, required: true, trim: true },
  diagnosisNotes: { type: String, trim: true },
  conditionPhotos: [{ type: String }],
  accessoriesReceived: [{ type: String }],
  warrantyCovered: { type: Boolean, default: false },
  estimateAmount: { type: Number, default: 0, min: 0 },
  estimateApprovedAt: { type: Date },
  estimateApprovedBy: { type: String, trim: true },
  status: {
    type: String,
    enum: REPAIR_STATUSES,
    default: 'received',
  },
  assignedTechnician: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  parts: [repairPartSchema],
  labourCharge: { type: Number, default: 0, min: 0 },
  partsTotal: { type: Number, default: 0, min: 0 },
  totalAmount: { type: Number, default: 0, min: 0 },
  sale: { type: mongoose.Schema.Types.ObjectId, ref: 'Sale' },
  warehouse: { type: mongoose.Schema.Types.ObjectId, ref: 'Warehouse' },
  promisedDate: { type: Date },
  deliveredAt: { type: Date },
  statusHistory: [{
    status: { type: String, enum: REPAIR_STATUSES },
    note: { type: String },
    at: { type: Date, default: Date.now },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

applyTenantPlugin(repairJobSchema, { uniqueFields: ['jobNumber'] });
repairJobSchema.index({ tenantId: 1, status: 1, createdAt: -1 });
repairJobSchema.index({ tenantId: 1, assignedTechnician: 1, status: 1 });
repairJobSchema.index({ tenantId: 1, customer: 1, createdAt: -1 });

repairJobSchema.statics.STATUSES = REPAIR_STATUSES;

module.exports = mongoose.model('RepairJob', repairJobSchema);
