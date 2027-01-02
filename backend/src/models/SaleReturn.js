const mongoose = require('mongoose');
const { applyTenantPlugin } = require('./plugins/tenantPlugin');

const returnItemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  productName: { type: String, required: true },
  sku: { type: String },
  quantity: { type: Number, required: true },
  unit: { type: String },
  unitFactor: { type: Number, default: 1 },
  baseQuantity: { type: Number },
  unitPrice: { type: Number, required: true },
  subtotal: { type: Number, required: true },
  originalSale: { type: mongoose.Schema.Types.ObjectId, ref: 'Sale' },
  invoiceNumber: { type: String },
  serialUnit: { type: mongoose.Schema.Types.ObjectId, ref: 'SerialUnit' },
  serialNumber: { type: String, trim: true },
  condition: { type: String, enum: ['available', 'damaged'], default: 'available' },
  recipeDeducted: [{
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    productName: { type: String },
    qty: { type: Number },
    role: { type: String },
  }],
});

const saleReturnSchema = new mongoose.Schema({
  returnNumber: { type: String, required: true },
  originalSale: { type: mongoose.Schema.Types.ObjectId, ref: 'Sale', required: true },
  originalSales: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Sale' }],
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer' },
  items: [returnItemSchema],
  subtotal: { type: Number, default: 0 },
  vatAmount: { type: Number, default: 0 },
  total: { type: Number, required: true },
  commissionReversed: { type: Number, default: 0 },
  refundMethod: { type: String, enum: ['cash', 'bank', 'credit_note'], default: 'cash' },
  reason: { type: String },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  appliedToSale: { type: mongoose.Schema.Types.ObjectId, ref: 'Sale' },
  warehouse: { type: mongoose.Schema.Types.ObjectId, ref: 'Warehouse' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

applyTenantPlugin(saleReturnSchema, { uniqueFields: ['returnNumber'] });

module.exports = mongoose.model('SaleReturn', saleReturnSchema);
