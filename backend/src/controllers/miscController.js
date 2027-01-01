const mongoose = require('mongoose');
const { scoped, parsePaging } = require('../utils/tenantQuery');
const Category = require('../models/Category');
const Brand = require('../models/Brand');
const { Unit } = require('../models/Unit');
const { Warehouse, StockMovement } = require('../models/Warehouse');
const Settings = require('../models/Settings');
const Notification = require('../models/Notification');
const Product = require('../models/Product');

function relatedProductIds(input) {
  if (!Array.isArray(input)) return undefined;
  return [...new Set(input.map((id) => String(id)).filter((id) => mongoose.Types.ObjectId.isValid(id)))].slice(0, 8);
}

exports.getCategories = async (req, res) => {
  const categories = await Category.find(scoped(req, { isActive: true }))
    .populate('parent', 'name')
    .populate('relatedProducts', 'name sku sellingPrice wholesalePrice dealerPrice currentStock images attrs commissionPercent')
    .lean();
  res.json({ success: true, data: categories });
};

exports.createCategory = async (req, res) => {
  const relatedProducts = relatedProductIds(req.body.relatedProducts);
  const category = await Category.create({
    name: req.body.name,
    description: req.body.description,
    ...(relatedProducts ? { relatedProducts } : {}),
  });
  res.status(201).json({ success: true, data: category });
};

exports.updateCategory = async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    if (!name) return res.status(400).json({ success: false, message: 'Category name is required.' });
    const update = { name, description: req.body.description };
    const relatedProducts = relatedProductIds(req.body.relatedProducts);
    if (relatedProducts) update.relatedProducts = relatedProducts;
    const category = await Category.findByIdAndUpdate(
      req.params.id,
      update,
      { new: true, runValidators: true }
    );
    if (!category) return res.status(404).json({ success: false, message: 'Category not found.' });
    res.json({ success: true, data: category });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteCategory = async (req, res) => {
  try {
    const inUse = await Product.countDocuments({ category: req.params.id, isActive: true });
    if (inUse > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete: ${inUse} product(s) still use this category.`,
      });
    }
    const category = await Category.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
    if (!category) return res.status(404).json({ success: false, message: 'Category not found.' });
    res.json({ success: true, message: 'Category deleted.' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getBrands = async (req, res) => {
  const brands = await Brand.find(scoped(req, { isActive: true })).lean();
  res.json({ success: true, data: brands });
};

exports.createBrand = async (req, res) => {
  const brand = await Brand.create(req.body);
  res.status(201).json({ success: true, data: brand });
};

exports.updateBrand = async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    if (!name) return res.status(400).json({ success: false, message: 'Brand name is required.' });
    const brand = await Brand.findByIdAndUpdate(
      req.params.id,
      { name, description: req.body.description },
      { new: true, runValidators: true }
    );
    if (!brand) return res.status(404).json({ success: false, message: 'Brand not found.' });
    res.json({ success: true, data: brand });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ success: false, message: 'A brand with this name already exists.' });
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteBrand = async (req, res) => {
  try {
    const inUse = await Product.countDocuments({ brand: req.params.id, isActive: true });
    if (inUse > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete: ${inUse} product(s) still use this brand.`,
      });
    }
    const brand = await Brand.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
    if (!brand) return res.status(404).json({ success: false, message: 'Brand not found.' });
    res.json({ success: true, message: 'Brand deleted.' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getUnits = async (req, res) => {
  const {
    unitAllowedForIndustry,
    sortUnitsForIndustry,
    syncTenantUnits,
  } = require('../services/tenantService');
  const industry = req.tenant?.industry || 'hardware';
  if (industry === 'paint' || industry === 'cafe' || industry === 'hotel') {
    await syncTenantUnits(industry);
  }
  const units = await Unit.find(scoped(req, { isActive: true })).lean();
  const filtered = sortUnitsForIndustry(
    units.filter((unit) => unitAllowedForIndustry(unit, industry)),
    industry
  );
  res.json({ success: true, data: filtered });
};

exports.createUnit = async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const shortName = String(req.body.shortName || req.body.symbol || '').trim() || name.slice(0, 6);
    if (!name) return res.status(400).json({ success: false, message: 'Unit name is required.' });
    const existing = await Unit.findOne(scoped(req, {
      $or: [
        { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
        { shortName: new RegExp(`^${shortName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
      ],
    }));
    if (existing) {
      if (!existing.isActive) {
        existing.isActive = true;
        existing.name = name;
        existing.shortName = shortName;
        await existing.save();
        return res.status(200).json({ success: true, data: existing });
      }
      return res.status(400).json({ success: false, message: 'A unit with this name already exists.' });
    }
    const unit = await Unit.create({ name, shortName, isActive: true });
    res.status(201).json({ success: true, data: unit });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ success: false, message: 'A unit with this name already exists.' });
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getWarehouses = async (req, res) => {
  const warehouses = await Warehouse.find(scoped(req, { isActive: true })).sort({ isDefault: -1, name: 1 }).lean();
  res.json({ success: true, data: warehouses });
};

exports.getStockMovements = async (req, res) => {
  const { product } = req.query;
  const { page, limit, skip } = parsePaging(req.query, { defaultLimit: 50, max: 100 });
  const query = scoped(req, product ? { product } : {});
  const [movements, total] = await Promise.all([
    StockMovement.find(query)
      .populate('product', 'name sku')
      .populate('warehouse', 'name')
      .populate('createdBy', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    StockMovement.countDocuments(query),
  ]);
  res.json({ success: true, data: movements, pagination: { total, page, pages: Math.ceil(total / limit) || 1, limit } });
};

exports.getSettings = async (req, res) => {
  let settings = await Settings.findOne();
  if (!settings) settings = await Settings.create({});
  if (!settings.calendarType) {
    settings.calendarType = 'bs';
    await settings.save();
  }
  const data = settings.toObject ? settings.toObject() : { ...settings };
  data.whatsappHasToken = Boolean(data.whatsappAccessToken);
  delete data.whatsappAccessToken;
  res.json({ success: true, data });
};

exports.updateSettings = async (req, res) => {
  const payload = { ...req.body };
  delete payload.whatsappHasToken;
  if (typeof payload.whatsappAccessToken === 'string' && !payload.whatsappAccessToken.trim()) {
    delete payload.whatsappAccessToken;
  }
  let settings = await Settings.findOne();
  if (!settings) settings = await Settings.create(payload);
  else settings = await Settings.findByIdAndUpdate(settings._id, payload, { new: true });
  const data = settings.toObject ? settings.toObject() : { ...settings };
  data.whatsappHasToken = Boolean(data.whatsappAccessToken);
  delete data.whatsappAccessToken;
  res.json({ success: true, data });
};

exports.testWhatsApp = async (req, res) => {
  try {
    const { sendTestWhatsApp } = require('../services/whatsappService');
    const result = await sendTestWhatsApp({
      phone: req.body?.phone,
      settingsOverride: {
        whatsappPhoneNumberId: req.body?.whatsappPhoneNumberId,
        whatsappAccessToken: req.body?.whatsappAccessToken,
        whatsappApiVersion: req.body?.whatsappApiVersion,
        whatsappTemplateName: req.body?.whatsappTemplateName,
        whatsappTemplateLang: req.body?.whatsappTemplateLang,
      },
    });
    if (!result.ok) {
      return res.status(400).json({ success: false, message: result.error });
    }
    res.json({ success: true, message: 'Test WhatsApp message sent!', data: { messageId: result.messageId } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getNotifications = async (req, res) => {
  const notifications = await Notification.find(scoped(req))
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  res.json({ success: true, data: notifications });
};

exports.globalSearch = async (req, res) => {
  const { q } = req.query;
  if (!q) return res.json({ success: true, data: { products: [], customers: [], sales: [] } });

  const Customer = require('../models/Customer');
  const Sale = require('../models/Sale');

  const [products, customers, sales] = await Promise.all([
    Product.find(scoped(req, {
      isActive: true,
      $or: [
        { name: { $regex: q, $options: 'i' } },
        { sku: { $regex: q, $options: 'i' } },
        { barcode: { $regex: q, $options: 'i' } },
      ],
    })).limit(10).select('name sku sellingPrice currentStock').lean(),
    Customer.find(scoped(req, {
      isActive: true,
      $or: [
        { name: { $regex: q, $options: 'i' } },
        { phone: { $regex: q, $options: 'i' } },
      ],
    })).limit(10).select('name phone outstanding').lean(),
    Sale.find(scoped(req, {
      $or: [
        { invoiceNumber: { $regex: q, $options: 'i' } },
        { customerName: { $regex: q, $options: 'i' } },
      ],
    })).limit(10).select('invoiceNumber total customerName createdAt').lean(),
  ]);

  res.json({ success: true, data: { products, customers, sales } });
};
