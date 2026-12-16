const Sale = require('../models/Sale');
const Settings = require('../models/Settings');

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function seqFromNumber(invoiceNumber) {
  const parsed = parseInt(String(invoiceNumber || '').split('-').pop() || '', 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatNumber(prefix, seq, pad = 6) {
  return `${prefix}-${String(seq).padStart(pad, '0')}`;
}

async function maxSequence(Model, prefix) {
  const escaped = escapeRegex(prefix);
  const [row] = await Model.aggregate([
    { $match: { invoiceNumber: { $regex: `^${escaped}-\\d+$` } } },
    {
      $project: {
        n: {
          $convert: {
            input: { $arrayElemAt: [{ $split: ['$invoiceNumber', '-'] }, -1] },
            to: 'int',
            onError: 0,
            onNull: 0,
          },
        },
      },
    },
    { $group: { _id: null, max: { $max: '$n' } } },
  ]);
  return Number(row?.max) || 0;
}

async function nextNumber(Model, prefix, startNum = 1, pad = 6) {
  const max = await maxSequence(Model, prefix);
  return formatNumber(prefix, Math.max(startNum, max + 1), pad);
}

async function nextInvoiceNumber(prefix) {
  const settings = await Settings.findOne().select('invoicePrefix invoiceStartNumber').lean();
  const usePrefix = prefix || settings?.invoicePrefix || 'INV';
  const startNum = settings?.invoiceStartNumber || 1;
  return nextNumber(Sale, usePrefix, startNum);
}

async function nextPurchaseNumber(type = 'invoice') {
  const Purchase = require('../models/Purchase');
  const prefix = type === 'order' ? 'POR' : 'PUR';
  return nextNumber(Purchase, prefix, 1);
}

function isDuplicateInvoiceNumber(error) {
  const msg = String(error?.message || '');
  return error?.code === 11000 && /invoiceNumber/i.test(msg);
}

async function createWithUniqueNumber(Model, prefix, build, { startNum = 1, attempts = 15 } = {}) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const invoiceNumber = await nextNumber(Model, prefix, startNum);
    try {
      return await build(invoiceNumber);
    } catch (error) {
      lastError = error;
      if (!isDuplicateInvoiceNumber(error)) throw error;
    }
  }
  const err = new Error('Could not allocate a unique voucher number. Please try saving again.');
  err.statusCode = 409;
  err.cause = lastError;
  throw err;
}

module.exports = {
  seqFromNumber,
  nextNumber,
  nextInvoiceNumber,
  nextPurchaseNumber,
  isDuplicateInvoiceNumber,
  createWithUniqueNumber,
};
