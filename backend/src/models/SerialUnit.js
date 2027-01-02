const mongoose = require('mongoose');
const { applyTenantPlugin } = require('./plugins/tenantPlugin');

const SERIAL_STATUSES = [
  'available',
  'display',
  'demo',
  'reserved',
  'sold',
  'rented',
  'in_repair',
  'damaged',
  'returned',
];

const serialUnitSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  serialNumber: { type: String, required: true, trim: true },
  warehouse: { type: mongoose.Schema.Types.ObjectId, ref: 'Warehouse' },
  status: {
    type: String,
    enum: SERIAL_STATUSES,
    default: 'available',
  },
  purchase: { type: mongoose.Schema.Types.ObjectId, ref: 'Purchase' },
  purchaseDate: { type: Date },
  landedCost: { type: Number, default: 0 },
  sale: { type: mongoose.Schema.Types.ObjectId, ref: 'Sale' },
  saleDate: { type: Date },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer' },
  warrantyMonths: { type: Number, default: 0 },
  warrantyStartDate: { type: Date },
  warrantyEndDate: { type: Date },
  currentRepairJob: { type: mongoose.Schema.Types.ObjectId, ref: 'RepairJob' },
  notes: { type: String, trim: true },
}, { timestamps: true });

applyTenantPlugin(serialUnitSchema, { uniqueFields: ['serialNumber'] });
serialUnitSchema.index({ tenantId: 1, product: 1, status: 1 });
serialUnitSchema.index({ tenantId: 1, status: 1, updatedAt: -1 });
serialUnitSchema.index({ tenantId: 1, sale: 1 });
serialUnitSchema.index({ tenantId: 1, customer: 1 });

serialUnitSchema.statics.STATUSES = SERIAL_STATUSES;

module.exports = mongoose.model('SerialUnit', serialUnitSchema);
