const Product = require('../models/Product');
const SerialUnit = require('../models/SerialUnit');
const { DEFAULT_ROLES } = require('../config/permissions');
const { sessionOpts } = require('./mongoTransaction');

function effectivePermissions(user) {
  if (!user) return [];
  if (user.role === 'super_admin' || user.role === 'platform_admin') return ['*'];
  if (Array.isArray(user.permissions) && user.permissions.length) return user.permissions;
  return DEFAULT_ROLES[user.role]?.permissions || [];
}

function canViewCost(user) {
  const perms = effectivePermissions(user);
  return perms.includes('*') || perms.includes('profit:view') || perms.includes('cost:view');
}

function stripProductCost(product, user) {
  if (!product || canViewCost(user)) return product;
  const clone = { ...product };
  delete clone.purchasePrice;
  if (Array.isArray(clone.priceHistory)) {
    clone.priceHistory = clone.priceHistory.filter((entry) => entry?.type !== 'purchase');
  }
  return clone;
}

function stripSaleCost(sale, user) {
  if (!sale || canViewCost(user)) return sale;
  const clone = { ...sale };
  if (Array.isArray(clone.items)) {
    clone.items = clone.items.map((item) => {
      const next = { ...item };
      delete next.costPrice;
      if (next.product && typeof next.product === 'object') {
        next.product = stripProductCost(next.product, user);
      }
      return next;
    });
  }
  return clone;
}

function maxDiscountPercentFor(user) {
  const perms = effectivePermissions(user);
  if (perms.includes('*') || perms.includes('discount:unlimited')) return 100;
  if (perms.includes('discount:15')) return 15;
  if (perms.includes('discount:5')) return 5;
  return 0;
}

async function stampBundleItems(items) {
  if (!Array.isArray(items) || !items.length) return items;
  const ids = items.map((i) => i.product).filter(Boolean);
  const products = await Product.find({ _id: { $in: ids }, isBundle: true })
    .select('bundleItems')
    .lean();
  if (!products.length) return items;

  const byId = new Map(products.map((p) => [String(p._id), p]));
  return items.map((item) => {
    const product = byId.get(String(item.product));
    if (!product || !Array.isArray(product.bundleItems) || !product.bundleItems.length) return item;
    if (Array.isArray(item.recipeDeducted) && item.recipeDeducted.length) return item;
    return {
      ...item,
      recipeDeducted: product.bundleItems.map((b) => ({
        product: b.product,
        productName: b.productName || 'Bundle component',
        qty: Number(b.qty) || 1,
        role: 'bundle',
      })),
    };
  });
}

async function validateSalePricingAndDiscounts(req, body) {
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) return;

  const maxPct = maxDiscountPercentFor(req.user);
  const hasOwnerApproval = Boolean(body.discountApprovedBy) || maxPct >= 100;

  // Check invoice-level discount percentage
  const subtotal = Number(body.subtotal) || items.reduce((s, i) => s + (Number(i.unitPrice) || 0) * (Number(i.quantity) || 0), 0);
  const invDiscVal = Number(body.discount) || 0;
  const invDiscPct = body.discountType === 'fixed'
    ? (subtotal > 0 ? (invDiscVal / subtotal) * 100 : 0)
    : invDiscVal;

  if (!hasOwnerApproval && invDiscPct > maxPct + 0.01) {
    const err = new Error(`Discount (${invDiscPct.toFixed(1)}%) exceeds your role limit of ${maxPct}%. Owner approval required.`);
    err.statusCode = 403;
    throw err;
  }

  const productIds = items.map((i) => i.product).filter(Boolean);
  const products = await Product.find({ _id: { $in: productIds } })
    .select('name sellingPrice minSellingPrice trackSerial warrantyMonths')
    .lean();
  const byId = new Map(products.map((p) => [String(p._id), p]));

  for (const item of items) {
    const product = byId.get(String(item.product));
    if (!product) continue;

    const qty = Number(item.quantity) || 0;
    const unitPrice = Number(item.unitPrice) || 0;
    const lineDisc = Number(item.discount) || 0;
    const linePct = item.discountType === 'fixed'
      ? (unitPrice * qty > 0 ? (lineDisc / (unitPrice * qty)) * 100 : 0)
      : lineDisc;

    if (!hasOwnerApproval && linePct > maxPct + 0.01) {
      const err = new Error(`Item discount on ${product.name} (${linePct.toFixed(1)}%) exceeds your role limit of ${maxPct}%.`);
      err.statusCode = 403;
      throw err;
    }

    const effectiveUnit = item.discountType === 'fixed'
      ? (qty > 0 ? unitPrice - lineDisc / qty : unitPrice)
      : unitPrice * (1 - lineDisc / 100);

    if (!hasOwnerApproval && Number(product.minSellingPrice) > 0 && effectiveUnit + 0.01 < Number(product.minSellingPrice)) {
      const err = new Error(`Price for ${product.name} (${effectiveUnit.toFixed(2)}) is below minimum selling price (${product.minSellingPrice}). Owner approval required.`);
      err.statusCode = 403;
      throw err;
    }

    if (product.trackSerial && body.isHeld !== true && body.type !== 'quotation') {
      const serials = Array.isArray(item.serialNumbers) ? item.serialNumbers.filter(Boolean) : [];
      if (serials.length > 0 && serials.length !== Math.round(qty)) {
        const err = new Error(`${product.name} requires exactly ${Math.round(qty)} serial number(s); received ${serials.length}.`);
        err.statusCode = 400;
        throw err;
      }
    }
  }
}

function allocateLandedCosts(purchase) {
  const items = Array.isArray(purchase.items) ? purchase.items : [];
  const extraCharges = (Number(purchase.freightCost) || 0)
    + (Number(purchase.customsCost) || 0)
    + (Number(purchase.otherCosts) || 0);
  const baseTotal = items.reduce((s, item) => s + (Number(item.unitPrice) || 0) * (Number(item.quantity) || 0), 0);

  return items.map((item) => {
    const qty = Number(item.quantity) || 0;
    const unitPrice = Number(item.unitPrice) || 0;
    if (qty <= 0 || extraCharges <= 0 || baseTotal <= 0) {
      item.landedUnitCost = unitPrice;
      return unitPrice;
    }
    const lineValue = unitPrice * qty;
    const allocated = (lineValue / baseTotal) * extraCharges;
    const landed = Math.round((unitPrice + allocated / qty) * 100) / 100;
    item.landedUnitCost = landed;
    return landed;
  });
}

function addMonths(date, months) {
  const d = new Date(date);
  d.setMonth(d.getMonth() + Number(months || 0));
  return d;
}

async function createSerialUnitsForPurchase(purchase, warehouseId, session) {
  const items = Array.isArray(purchase.items) ? purchase.items : [];
  const productIds = items.map((i) => i.product).filter(Boolean);
  const products = await Product.find({ _id: { $in: productIds } })
    .select('warrantyMonths trackSerial')
    .lean();
  const byId = new Map(products.map((p) => [String(p._id), p]));

  const docs = [];
  for (const item of items) {
    const serials = Array.isArray(item.serialNumbers)
      ? item.serialNumbers.map((s) => String(s || '').trim()).filter(Boolean)
      : [];
    if (!serials.length) continue;

    const product = byId.get(String(item.product));
    const landedCost = Number(item.landedUnitCost ?? item.unitPrice) || 0;
    for (const serialNumber of serials) {
      docs.push({
        product: item.product,
        serialNumber,
        warehouse: warehouseId,
        status: 'available',
        purchase: purchase._id,
        purchaseDate: purchase.createdAt || new Date(),
        landedCost,
        warrantyMonths: Number(product?.warrantyMonths) || 0,
      });
    }
  }
  if (docs.length) {
    await SerialUnit.insertMany(docs, sessionOpts(session));
  }
}

async function lockSerialUnitsForSale(sale, session) {
  const items = Array.isArray(sale.items) ? sale.items : [];
  const saleDate = sale.createdAt || new Date();
  const customerId = sale.customer?._id || sale.customer || undefined;

  for (const item of items) {
    const serials = Array.isArray(item.serialNumbers)
      ? item.serialNumbers.map((s) => String(s || '').trim()).filter(Boolean)
      : [];
    if (!serials.length) continue;

    const product = await Product.findById(item.product).select('warrantyMonths name').lean();
    const lockedIds = [];

    for (const serialNumber of serials) {
      const existing = await SerialUnit.findOne({ serialNumber }).session(session || null);
      if (!existing) {
        const err = new Error(`Serial number "${serialNumber}" not found in inventory.`);
        err.statusCode = 400;
        throw err;
      }
      const warrantyMonths = Number(existing.warrantyMonths || product?.warrantyMonths || 0);
      const updated = await SerialUnit.findOneAndUpdate(
        {
          _id: existing._id,
          status: { $in: ['available', 'display', 'demo', 'reserved'] },
        },
        {
          $set: {
            status: 'sold',
            sale: sale._id,
            saleDate,
            customer: customerId,
            warrantyMonths,
            warrantyStartDate: saleDate,
            warrantyEndDate: warrantyMonths > 0 ? addMonths(saleDate, warrantyMonths) : undefined,
          },
        },
        { new: true, ...sessionOpts(session) }
      );
      if (!updated) {
        const err = new Error(`Serial number "${serialNumber}" is not available (current status: ${existing.status}).`);
        err.statusCode = 409;
        throw err;
      }
      lockedIds.push(updated._id);
    }
    item.serialUnits = lockedIds;
  }
}

async function releaseSerialUnitsForSale(sale, session) {
  await SerialUnit.updateMany(
    { sale: sale._id, status: 'sold' },
    {
      $set: { status: 'available' },
      $unset: { sale: '', saleDate: '', customer: '', warrantyStartDate: '', warrantyEndDate: '' },
    },
    sessionOpts(session)
  );
}

module.exports = {
  canViewCost,
  stripProductCost,
  stripSaleCost,
  maxDiscountPercentFor,
  stampBundleItems,
  validateSalePricingAndDiscounts,
  allocateLandedCosts,
  createSerialUnitsForPurchase,
  lockSerialUnitsForSale,
  releaseSerialUnitsForSale,
};
