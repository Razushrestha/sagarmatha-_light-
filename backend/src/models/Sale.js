const mongoose = require('mongoose');
const { applyTenantPlugin } = require('./plugins/tenantPlugin');

const saleItemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
  productName: { type: String, required: true },
  sku: { type: String },
  quantity: { type: Number, required: true, min: 0.01 },
  unit: { type: String },
  unitFactor: { type: Number, default: 1 },
  baseQuantity: { type: Number },
  unitPrice: { type: Number, required: true },
  discount: { type: Number, default: 0 },
  discountType: { type: String, enum: ['percent', 'fixed'], default: 'percent' },
  discountApprovedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  discountApprovalReason: { type: String, trim: true },
  cancelReason: { type: String, trim: true },
  cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  cancelledAt: { type: Date },
  vatRate: { type: Number, default: 13 },
  vatAmount: { type: Number, default: 0 },
  subtotal: { type: Number, required: true },
  costPrice: { type: Number, default: 0 },
  categoryName: { type: String },
  commissionPercent: { type: Number, default: 0, min: 0, max: 100 },
  commission: { type: Number, default: 0 },
  returnedQuantity: { type: Number, default: 0, min: 0 },
  tinted: { type: Boolean, default: false },
  shadeCode: { type: String },
  modifiers: [{
    group: { type: String },
    option: { type: String },
    priceDelta: { type: Number, default: 0 },
  }],
  recipeDeducted: [{
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    productName: { type: String },
    qty: { type: Number },
    role: { type: String },
  }],
  complimentary: { type: Boolean, default: false },
  compReason: { type: String },
  serialUnits: [{ type: mongoose.Schema.Types.ObjectId, ref: 'SerialUnit' }],
  serialNumbers: [{ type: String, trim: true }],
});

const paymentSchema = new mongoose.Schema({
  method: {
    type: String,
    enum: ['cash', 'bank', 'card', 'qr', 'esewa', 'khalti', 'fonepay', 'credit'],
    required: true,
  },
  amount: { type: Number, required: true },
  reference: { type: String },
  bankName: { type: String },
  cardLast4: { type: String },
  approvalCode: { type: String },
});

const saleSchema = new mongoose.Schema({
  invoiceNumber: { type: String, required: true },
  type: { type: String, enum: ['invoice', 'estimate', 'wholesale', 'quotation', 'order'], default: 'invoice' },
  challanNumber: { type: String, trim: true },
  status: {
    type: String,
    enum: ['draft', 'pending', 'completed', 'cancelled', 'returned', 'partial_return'],
    default: 'completed',
  },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer' },
  customerName: { type: String },
  customerPhone: { type: String },
  customerAddress: { type: String },
  customerPan: { type: String },
  salespersonName: { type: String, trim: true },
  electrician: { type: mongoose.Schema.Types.ObjectId, ref: 'Electrician' },
  commissionRate: { type: Number, default: 5 },
  commissionTotal: { type: Number, default: 0 },
  returnedTotal: { type: Number, default: 0 },
  returnedVat: { type: Number, default: 0 },
  returnedCommission: { type: Number, default: 0 },
  refundedAmount: { type: Number, default: 0 },
  items: [saleItemSchema],
  subtotal: { type: Number, default: 0 },
  discount: { type: Number, default: 0 },
  discountType: { type: String, enum: ['percent', 'fixed'], default: 'percent' },
  discountApprovedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  discountApprovalReason: { type: String, trim: true },
  cancelReason: { type: String, trim: true },
  cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  cancelledAt: { type: Date },
  vatAmount: { type: Number, default: 0 },
  serviceChargePercent: { type: Number, default: 0 },
  serviceChargeAmount: { type: Number, default: 0 },
  total: { type: Number, required: true },
  amountPaid: { type: Number, default: 0 },
  amountDue: { type: Number, default: 0 },
  payments: [paymentSchema],
  changeAmount: { type: Number, default: 0 },
  isVatBill: { type: Boolean, default: true },
  notes: { type: String },
  serviceType: { type: String, enum: ['dine_in', 'takeaway', 'delivery'] },
  tokenNumber: { type: String },
  deliveryPlatform: { type: String, enum: ['pathao', 'foodmandu', 'phone', 'other'] },
  deliveryFee: { type: Number, default: 0, min: 0 },
  table: { type: mongoose.Schema.Types.ObjectId, ref: 'DiningTable' },
  splitFrom: { type: mongoose.Schema.Types.ObjectId, ref: 'Sale' },
  happyHourPercent: { type: Number, default: 0 },
  loyaltyStampsAwarded: { type: Number, default: 0 },
  irdStatus: { type: String, enum: ['skipped', 'queued', 'sent'], default: 'skipped' },
  irdSyncedAt: { type: Date },
  whatsappStatus: { type: String, enum: ['none', 'pending', 'sent', 'failed', 'skipped'], default: 'none' },
  whatsappMessageId: { type: String },
  whatsappSentAt: { type: Date },
  whatsappError: { type: String },
  fiscalYear: { type: String },
  folioId: { type: mongoose.Schema.Types.ObjectId, default: null, ref: 'Folio' },
  shift: { type: mongoose.Schema.Types.ObjectId, ref: 'Shift' },
  warehouse: { type: mongoose.Schema.Types.ObjectId, ref: 'Warehouse' },
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project' },
  validityDate: { type: Date },
  terms: { type: String },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  heldAt: { type: Date },
  isHeld: { type: Boolean, default: false },
}, { timestamps: true });

saleSchema.index({ invoiceNumber: 'text', customerName: 'text' });
saleSchema.index({ type: 1, status: 1, createdAt: -1 });
saleSchema.index({ customer: 1, type: 1, isHeld: 1 });
saleSchema.index({ createdAt: -1 });
saleSchema.index({ electrician: 1, createdAt: -1 });

applyTenantPlugin(saleSchema, { uniqueFields: ['invoiceNumber'] });
saleSchema.index({ tenantId: 1, type: 1, isHeld: 1, createdAt: -1 });
saleSchema.index({ tenantId: 1, status: 1, createdAt: -1 });
saleSchema.index({ tenantId: 1, customer: 1, createdAt: -1 });
saleSchema.index({ tenantId: 1, electrician: 1, createdAt: -1 });
saleSchema.index({ tenantId: 1, folioId: 1, createdAt: -1 });
saleSchema.index({ tenantId: 1, table: 1, isHeld: 1 });
saleSchema.index({ tenantId: 1, serviceType: 1, createdAt: -1 });

module.exports = mongoose.model('Sale', saleSchema);
