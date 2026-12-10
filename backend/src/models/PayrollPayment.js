const mongoose = require('mongoose');
const { applyTenantPlugin } = require('./plugins/tenantPlugin');

const payrollPaymentSchema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  employeeName: { type: String, required: true },
  type: { type: String, enum: ['salary', 'advance'], required: true },
  amount: { type: Number, required: true, min: 0.01 },
  period: { type: String, required: true },
  notes: { type: String },
  expense: { type: mongoose.Schema.Types.ObjectId, ref: 'Expense' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

applyTenantPlugin(payrollPaymentSchema);
payrollPaymentSchema.index({ tenantId: 1, employee: 1, period: 1, createdAt: -1 });

module.exports = mongoose.model('PayrollPayment', payrollPaymentSchema);
