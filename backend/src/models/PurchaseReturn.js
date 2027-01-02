const mongoose = require('mongoose');
const { applyTenantPlugin } = require('./plugins/tenantPlugin');

const returnItemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  productName: { type: String, required: true },
  quantity: { type: Number, required: true, min: 0.01 },
  unit: { type: String },
  unitFactor: { type: Number, default: 1 },
  baseQuantity: { type: Number },
  unitPrice: { type: Number, required: true },
  subtotal: { type: Number, required: true },
});

const purchaseReturnSchema = new mongoose.Schema({
  returnNumber: { type: String, required: true },
  originalPurchase: { type: mongoose.Schema.Types.ObjectId, ref: 'Purchase', required: true },
  supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', required: true },
  items: [returnItemSchema],
  subtotal: { type: Number, default: 0 },
  vatAmount: { type: Number, default: 0 },
  total: { type: Number, required: true },
  refundMethod: { type: String, enum: ['cash', 'bank', 'credit_note'], default: 'credit_note' },
  reason: { type: String },
  warehouse: { type: mongoose.Schema.Types.ObjectId, ref: 'Warehouse' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

applyTenantPlugin(purchaseReturnSchema, { uniqueFields: ['returnNumber'] });

module.exports = mongoose.model('PurchaseReturn', purchaseReturnSchema);
