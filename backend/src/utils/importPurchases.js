const Purchase = require('../models/Purchase');
const { processPurchase } = require('../services/transactionService');
const { startOfKathmanduDay } = require('./businessDates');
const { createWithUniqueNumber } = require('./invoiceNumber');

function money(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

async function createPurchasesFromImport({ supplierId, warehouseId, userId, req, lines }) {
  const groups = new Map();
  for (const line of lines || []) {
    const qty = Number(line.quantity);
    if (!(qty > 0) || !line.product) continue;
    const key = String(line.invoiceNo || '').trim() || '__single__';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(line);
  }

  const created = [];
  for (const [key, group] of groups) {
    const itemsMap = new Map();
    for (const line of group) {
      const id = String(line.product);
      const qty = Number(line.quantity);
      const rate = money(line.unitPrice);
      const prev = itemsMap.get(id);
      if (prev) {
        prev.quantity += qty;
        prev.subtotal = money(prev.quantity * prev.unitPrice);
      } else {
        itemsMap.set(id, {
          product: line.product,
          productName: line.productName,
          quantity: qty,
          unitPrice: rate,
          discount: 0,
          vatRate: 0,
          vatAmount: 0,
          subtotal: money(qty * rate),
        });
      }
    }
    const items = [...itemsMap.values()].filter((item) => item.quantity > 0);
    if (!items.length) continue;

    const subtotal = money(items.reduce((sum, item) => sum + item.subtotal, 0));
    const supplierInv = key === '__single__' ? '' : key;
    const ymd = String(group.find((line) => line.billDate)?.billDate || '').slice(0, 10);
    const when = /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? startOfKathmanduDay(ymd) : new Date();
    const notes = [
      supplierInv ? `Supplier Inv: ${supplierInv}` : '',
      'Imported from supplier CSV/Excel',
    ].filter(Boolean).join('\n');

    const purchase = await createWithUniqueNumber(Purchase, 'PUR', (invoiceNumber) => Purchase.create({
      invoiceNumber,
      type: 'invoice',
      status: 'completed',
      supplier: supplierId,
      warehouse: warehouseId,
      items,
      subtotal,
      freightCost: 0,
      otherCosts: 0,
      vatAmount: 0,
      total: subtotal,
      amountPaid: 0,
      amountDue: subtotal,
      debit: 0,
      credit: subtotal,
      payments: [],
      notes,
      createdBy: userId,
      createdAt: when,
    }));
    await processPurchase(purchase, userId, req);
    created.push({ _id: purchase._id, invoiceNumber: purchase.invoiceNumber, total: subtotal });
  }
  return created;
}

module.exports = { createPurchasesFromImport };
