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
  const rows = await Model.find({ invoiceNumber: new RegExp(`^${escaped}-`, 'i') })
    .select('invoiceNumber')
    .lean();
  let max = 0;
  for (const row of rows) {
    const n = seqFromNumber(row.invoiceNumber);
    if (n > max) max = n;
  }
  return max;
}

async function nextNumber(Model, prefix, startNum = 1, pad = 6) {
  let seq = Math.max(startNum, (await maxSequence(Model, prefix)) + 1);
  for (let i = 0; i < 100; i += 1) {
    const candidate = formatNumber(prefix, seq, pad);
    const taken = await Model.exists({ invoiceNumber: candidate });
    if (!taken) return candidate;
    seq += 1;
  }
  return formatNumber(prefix, seq, pad);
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
  let cur = error;
  for (let i = 0; i < 5 && cur; i += 1) {
    const msg = `${cur.message || ''} ${JSON.stringify(cur.keyPattern || {})} ${JSON.stringify(cur.keyValue || {})}`;
    const code = cur.code || cur.errorResponse?.code;
    if ((code === 11000 || /E11000/.test(msg)) && /invoiceNumber/i.test(msg)) return true;
    cur = cur.cause;
  }
  return false;
}

async function createWithUniqueNumber(Model, prefix, build, { startNum = 1, attempts = 20 } = {}) {
  let minSeq = startNum;
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const invoiceNumber = await nextNumber(Model, prefix, minSeq);
    try {
      return await build(invoiceNumber);
    } catch (error) {
      lastError = error;
      if (!isDuplicateInvoiceNumber(error)) throw error;
      minSeq = seqFromNumber(invoiceNumber) + 1;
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
