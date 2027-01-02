const mongoose = require('mongoose');
const { applyTenantPlugin } = require('./plugins/tenantPlugin');

const RENTAL_STATUSES = ['reserved', 'active', 'returned', 'overdue', 'cancelled'];

const rentalItemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
  productName: { type: String, required: true, trim: true },
  serialUnit: { type: mongoose.Schema.Types.ObjectId, ref: 'SerialUnit', required: true },
  serialNumber: { type: String, required: true, trim: true },
  dailyRate: { type: Number, default: 0, min: 0 },
  handoverChecklist: { type: String, trim: true },
  returnCondition: { type: String, enum: ['available', 'damaged', 'in_repair'], default: 'available' },
  damageCharge: { type: Number, default: 0, min: 0 },
});

const rentalSchema = new mongoose.Schema({
  rentalNumber: { type: String, required: true, trim: true },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer' },
  customerName: { type: String, required: true, trim: true },
  customerPhone: { type: String, trim: true },
  items: [rentalItemSchema],
  startDate: { type: Date, required: true },
  expectedReturnDate: { type: Date, required: true },
  actualReturnDate: { type: Date },
  depositAmount: { type: Number, default: 0, min: 0 },
  rentalCharge: { type: Number, default: 0, min: 0 },
  lateFee: { type: Number, default: 0, min: 0 },
  damageFee: { type: Number, default: 0, min: 0 },
  depositRefunded: { type: Number, default: 0, min: 0 },
  status: {
    type: String,
    enum: RENTAL_STATUSES,
    default: 'reserved',
  },
  notes: { type: String, trim: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

applyTenantPlugin(rentalSchema, { uniqueFields: ['rentalNumber'] });
rentalSchema.index({ tenantId: 1, status: 1, expectedReturnDate: 1 });
rentalSchema.index({ tenantId: 1, 'items.serialUnit': 1, status: 1 });

rentalSchema.statics.STATUSES = RENTAL_STATUSES;

module.exports = mongoose.model('Rental', rentalSchema);
