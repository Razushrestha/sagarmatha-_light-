const mongoose = require('mongoose');
const { applyTenantPlugin } = require('./plugins/tenantPlugin');

const productSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  sku: { type: String, required: true, trim: true },
  barcode: { type: String, trim: true },
  brand: { type: mongoose.Schema.Types.ObjectId, ref: 'Brand' },
  category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category' },
  subcategory: { type: mongoose.Schema.Types.ObjectId, ref: 'Category' },
  model: { type: String, trim: true },
  description: { type: String },
  images: [{ type: String }],
  purchasePrice: { type: Number, default: 0 },
  sellingPrice: { type: Number, required: true },
  commissionPercent: { type: Number, default: 5, min: 0, max: 100 },
  wholesalePrice: { type: Number },
  dealerPrice: { type: Number },
  projectPrice: { type: Number },
  minSellingPrice: { type: Number },
  vatInclusive: { type: Boolean, default: true },
  vatRate: { type: Number, default: 13 },
  unit: { type: mongoose.Schema.Types.ObjectId, ref: 'Unit' },
  purchaseUnit: { type: mongoose.Schema.Types.ObjectId, ref: 'Unit' },
  conversionFactor: { type: Number, default: 1 },
  alternateSellingPrice: { type: Number },
  currentStock: { type: Number, default: 0 },
  minStock: { type: Number, default: 5 },
  maxStock: { type: Number },
  rack: { type: String },
  shelf: { type: String },
  warehouse: { type: mongoose.Schema.Types.ObjectId, ref: 'Warehouse' },
  supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier' },
  trackSerial: { type: Boolean, default: false },
  warrantyMonths: { type: Number, default: 0 },
  color: { type: String, trim: true },
  size: { type: String, trim: true },
  variantLabel: { type: String, trim: true },
  isBundle: { type: Boolean, default: false },
  bundleItems: [{
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, trim: true },
    qty: { type: Number, required: true, min: 0.01 },
  }],
  attrs: { type: mongoose.Schema.Types.Mixed, default: {} },
  isActive: { type: Boolean, default: true },
  priceHistory: [{
    price: Number,
    date: { type: Date, default: Date.now },
    type: { type: String, enum: ['purchase', 'selling'] },
  }],
}, { timestamps: true });

productSchema.index({ name: 'text', sku: 'text', barcode: 'text' });
productSchema.index({ isActive: 1, name: 1 });
productSchema.index({ barcode: 1 });
productSchema.index({ category: 1, isActive: 1 });

applyTenantPlugin(productSchema, { uniqueFields: ['sku'] });
productSchema.index({ tenantId: 1, isActive: 1, name: 1 });
productSchema.index({ tenantId: 1, barcode: 1 });
productSchema.index({ tenantId: 1, category: 1, isActive: 1 });
productSchema.index({ tenantId: 1, brand: 1, isActive: 1 });
productSchema.index({ tenantId: 1, currentStock: 1 });

module.exports = mongoose.model('Product', productSchema);
