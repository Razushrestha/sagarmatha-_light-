const SerialUnit = require('../models/SerialUnit');
const RepairJob = require('../models/RepairJob');
const WarrantyClaim = require('../models/WarrantyClaim');
const Rental = require('../models/Rental');
const Product = require('../models/Product');
const Sale = require('../models/Sale');
const User = require('../models/User');
const { createAuditLog } = require('../middleware/audit');
const { scoped, parsePaging, mustBelongToShop } = require('../utils/tenantQuery');
const { withOptionalTransaction, sessionOpts } = require('../utils/mongoTransaction');
const { changeStock } = require('../utils/stock');
const { resolveWarehouseId } = require('../utils/warehouse');
const { canViewCost } = require('../utils/musicGuards');
const { nextInvoiceNumber } = require('../utils/invoiceNumber');
const { postSaleJournal } = require('../services/journalService');

function sanitizeSerial(doc, user) {
  if (!doc || canViewCost(user)) return doc;
  const clone = { ...doc };
  delete clone.landedCost;
  return clone;
}

function sanitizeRepair(doc, user) {
  if (!doc || canViewCost(user)) return doc;
  const clone = { ...doc };
  if (Array.isArray(clone.parts)) {
    clone.parts = clone.parts.map((p) => {
      const next = { ...p };
      delete next.unitCost;
      return next;
    });
  }
  return clone;
}

function isTechnicianScoped(user) {
  if (!user) return true;
  if (['super_admin', 'platform_admin', 'admin'].includes(user.role)) return false;
  if (Array.isArray(user.permissions) && user.permissions.includes('repair:assign')) return false;
  return user.role === 'technician';
}

async function nextSequentialNumber(Model, field, prefix) {
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const base = `${prefix}-${today}-`;
  const last = await Model.findOne({ [field]: { $regex: `^${base}` } })
    .sort({ [field]: -1 })
    .select(field)
    .lean();
  const lastSeq = last ? Number(String(last[field]).slice(base.length)) || 0 : 0;
  return `${base}${String(lastSeq + 1).padStart(3, '0')}`;
}

/* ===========================
   SERIAL UNITS & WARRANTY
=========================== */

exports.getSerialUnits = async (req, res) => {
  try {
    const { status, product, warehouse, search } = req.query;
    const { page, limit, skip } = parsePaging(req.query, { defaultLimit: 50, max: 200 });
    const query = scoped(req);
    if (status) query.status = status;
    if (product) query.product = product;
    if (warehouse) query.warehouse = warehouse;
    if (search) {
      query.serialNumber = { $regex: String(search).trim(), $options: 'i' };
    }

    const [items, total] = await Promise.all([
      SerialUnit.find(query)
        .populate('product', 'name sku brand model warrantyMonths')
        .populate('warehouse', 'name')
        .populate('customer', 'name phone')
        .populate('sale', 'invoiceNumber createdAt')
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      SerialUnit.countDocuments(query),
    ]);

    res.json({
      success: true,
      data: items.map((i) => sanitizeSerial(i, req.user)),
      pagination: { total, page, pages: Math.ceil(total / limit) || 1, limit },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.createSerialUnits = async (req, res) => {
  try {
    const { product: productId, warehouse, serialNumbers, status = 'available', notes } = req.body;
    const list = Array.isArray(serialNumbers)
      ? serialNumbers.map((s) => String(s || '').trim()).filter(Boolean)
      : req.body.serialNumber
        ? [String(req.body.serialNumber).trim()]
        : [];

    if (!productId || !list.length) {
      return res.status(400).json({ success: false, message: 'Product and at least one serial number are required.' });
    }
    const allowedInitial = ['available', 'display', 'demo', 'reserved', 'damaged'];
    if (!allowedInitial.includes(status)) {
      return res.status(400).json({ success: false, message: `Invalid initial status: ${status}` });
    }

    const product = await Product.findOne(scoped(req, { _id: productId })).lean();
    mustBelongToShop(product, req, 'Product not found.');

    const warehouseId = await resolveWarehouseId(warehouse || product.warehouse);
    const unique = [...new Set(list)];
    const existing = await SerialUnit.find(scoped(req, { serialNumber: { $in: unique } }))
      .select('serialNumber')
      .lean();
    if (existing.length) {
      return res.status(409).json({
        success: false,
        message: `Serial number(s) already exist: ${existing.map((e) => e.serialNumber).join(', ')}`,
      });
    }

    const created = await SerialUnit.insertMany(
      unique.map((serialNumber) => ({
        product: product._id,
        serialNumber,
        warehouse: warehouseId,
        status,
        landedCost: Number(product.purchasePrice) || 0,
        warrantyMonths: Number(product.warrantyMonths) || 0,
        notes,
      }))
    );

    await createAuditLog(req.user._id, 'create', 'serial_unit', created[0]._id, null, {
      product: product.name,
      count: created.length,
      serialNumbers: unique,
    }, req);

    res.status(201).json({
      success: true,
      data: created.map((c) => sanitizeSerial(c.toObject(), req.user)),
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

exports.updateSerialUnitStatus = async (req, res) => {
  try {
    const { status, warehouse, notes } = req.body;
    const unit = await SerialUnit.findOne(scoped(req, { _id: req.params.id }));
    mustBelongToShop(unit, req, 'Serial unit not found.');

    const manualAllowed = ['available', 'display', 'demo', 'reserved', 'in_repair', 'damaged', 'returned'];
    if (status) {
      if (['sold', 'rented'].includes(unit.status) && !['in_repair', 'returned', 'damaged'].includes(status)) {
        return res.status(400).json({
          success: false,
          message: `Cannot manually change a ${unit.status} unit to ${status}. Use return/cancel flow.`,
        });
      }
      if (!manualAllowed.includes(status)) {
        return res.status(400).json({ success: false, message: `Invalid status: ${status}` });
      }
      unit.status = status;
    }
    if (warehouse) unit.warehouse = warehouse;
    if (notes !== undefined) unit.notes = notes;
    await unit.save();

    await createAuditLog(req.user._id, 'update', 'serial_unit', unit._id, null, {
      serialNumber: unit.serialNumber,
      status: unit.status,
    }, req);

    res.json({ success: true, data: sanitizeSerial(unit.toObject(), req.user) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

exports.lookupWarranty = async (req, res) => {
  try {
    const q = String(req.query.q || req.query.serial || req.query.invoice || '').trim();
    if (!q) return res.status(400).json({ success: false, message: 'Provide a serial number or invoice number.' });

    let units = await SerialUnit.find(scoped(req, { serialNumber: { $regex: `^${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } }))
      .populate('product', 'name sku brand model warrantyMonths')
      .populate('customer', 'name phone')
      .populate('sale', 'invoiceNumber createdAt total')
      .lean();

    if (!units.length) {
      const sale = await Sale.findOne(scoped(req, { invoiceNumber: { $regex: `^${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } }))
        .select('_id invoiceNumber createdAt customer customerName customerPhone items')
        .lean();
      if (sale) {
        units = await SerialUnit.find(scoped(req, { sale: sale._id }))
          .populate('product', 'name sku brand model warrantyMonths')
          .populate('customer', 'name phone')
          .populate('sale', 'invoiceNumber createdAt total')
          .lean();
        if (!units.length) {
          return res.json({ success: true, data: { sale, units: [], claims: [], repairs: [] } });
        }
      }
    }

    const unitIds = units.map((u) => u._id);
    const [claims, repairs] = unitIds.length
      ? await Promise.all([
          WarrantyClaim.find(scoped(req, { serialUnit: { $in: unitIds } }))
            .populate('supplier', 'name phone')
            .sort({ createdAt: -1 })
            .lean(),
          RepairJob.find(scoped(req, { serialUnit: { $in: unitIds } }))
            .select('jobNumber status instrumentName problemDescription totalAmount createdAt')
            .sort({ createdAt: -1 })
            .lean(),
        ])
      : [[], []];

    const now = Date.now();
    const enriched = units.map((u) => ({
      ...sanitizeSerial(u, req.user),
      warrantyActive: Boolean(u.warrantyEndDate && new Date(u.warrantyEndDate).getTime() >= now),
    }));

    res.json({ success: true, data: { units: enriched, claims, repairs } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/* ===========================
   WARRANTY CLAIMS
=========================== */

exports.getWarrantyClaims = async (req, res) => {
  try {
    const query = scoped(req);
    if (req.query.status) query.status = req.query.status;
    const claims = await WarrantyClaim.find(query)
      .populate('serialUnit', 'serialNumber status warrantyEndDate')
      .populate('product', 'name sku')
      .populate('customer', 'name phone')
      .populate('supplier', 'name phone')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ success: true, data: claims });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.createWarrantyClaim = async (req, res) => {
  try {
    const { serialUnit: serialUnitId, supplier, issueDescription, notes } = req.body;
    if (!serialUnitId || !issueDescription) {
      return res.status(400).json({ success: false, message: 'Serial unit and issue description are required.' });
    }
    const unit = await SerialUnit.findOne(scoped(req, { _id: serialUnitId })).lean();
    mustBelongToShop(unit, req, 'Serial unit not found.');

    const claimNumber = await nextSequentialNumber(WarrantyClaim, 'claimNumber', 'WCL');
    const claim = await WarrantyClaim.create({
      claimNumber,
      serialUnit: unit._id,
      product: unit.product,
      sale: unit.sale,
      customer: unit.customer,
      supplier: supplier || undefined,
      issueDescription,
      notes,
      createdBy: req.user._id,
    });

    await createAuditLog(req.user._id, 'create', 'warranty_claim', claim._id, null, { claimNumber }, req);
    res.status(201).json({ success: true, data: claim });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

exports.updateWarrantyClaim = async (req, res) => {
  try {
    const claim = await WarrantyClaim.findOne(scoped(req, { _id: req.params.id }));
    mustBelongToShop(claim, req, 'Warranty claim not found.');

    const { status, supplier, notes, replacementSerialUnit } = req.body;
    if (status) {
      if (!WarrantyClaim.STATUSES.includes(status)) {
        return res.status(400).json({ success: false, message: `Invalid claim status: ${status}` });
      }
      claim.status = status;
      if (status === 'sent_to_supplier' && !claim.sentAt) claim.sentAt = new Date();
      if (['replaced', 'repaired', 'rejected', 'closed'].includes(status) && !claim.resolvedAt) {
        claim.resolvedAt = new Date();
      }
    }
    if (supplier !== undefined) claim.supplier = supplier || undefined;
    if (notes !== undefined) claim.notes = notes;
    if (replacementSerialUnit) claim.replacementSerialUnit = replacementSerialUnit;
    await claim.save();

    await createAuditLog(req.user._id, 'update', 'warranty_claim', claim._id, null, { status: claim.status }, req);
    res.json({ success: true, data: claim });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

/* ===========================
   REPAIR JOB CARDS
=========================== */

exports.getTechnicians = async (req, res) => {
  try {
    const users = await User.find(scoped(req, {
      isActive: true,
      role: { $in: ['technician', 'admin', 'super_admin'] },
    }))
      .select('name email role phone')
      .sort({ name: 1 })
      .lean();
    res.json({ success: true, data: users });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getRepairJobs = async (req, res) => {
  try {
    const { status, technician, search } = req.query;
    const { page, limit, skip } = parsePaging(req.query, { defaultLimit: 50, max: 200 });
    const query = scoped(req);

    if (isTechnicianScoped(req.user)) {
      query.assignedTechnician = req.user._id;
    } else if (technician) {
      query.assignedTechnician = technician;
    }
    if (status) query.status = status;
    if (search) {
      const rx = { $regex: String(search).trim(), $options: 'i' };
      query.$or = [
        { jobNumber: rx },
        { customerName: rx },
        { customerPhone: rx },
        { instrumentName: rx },
        { serialText: rx },
      ];
    }

    const [jobs, total] = await Promise.all([
      RepairJob.find(query)
        .populate('customer', 'name phone')
        .populate('assignedTechnician', 'name role')
        .populate('serialUnit', 'serialNumber status warrantyEndDate')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      RepairJob.countDocuments(query),
    ]);

    res.json({
      success: true,
      data: jobs.map((j) => sanitizeRepair(j, req.user)),
      pagination: { total, page, pages: Math.ceil(total / limit) || 1, limit },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getRepairJob = async (req, res) => {
  try {
    const job = await RepairJob.findOne(scoped(req, { _id: req.params.id }))
      .populate('customer', 'name phone address')
      .populate('assignedTechnician', 'name email role')
      .populate('serialUnit', 'serialNumber status warrantyStartDate warrantyEndDate')
      .populate('createdBy', 'name')
      .lean();
    mustBelongToShop(job, req, 'Repair job not found.');

    if (isTechnicianScoped(req.user) && String(job.assignedTechnician?._id || job.assignedTechnician) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'You can only view repair jobs assigned to you.' });
    }

    res.json({ success: true, data: sanitizeRepair(job, req.user) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

exports.createRepairJob = async (req, res) => {
  try {
    const {
      customer,
      customerName,
      customerPhone,
      serialUnit: serialUnitId,
      serialText,
      instrumentName,
      brand,
      model,
      problemDescription,
      conditionPhotos,
      accessoriesReceived,
      estimateAmount = 0,
      labourCharge = 0,
      assignedTechnician,
      promisedDate,
      warehouse,
    } = req.body;

    if (!customerName || !instrumentName || !problemDescription) {
      return res.status(400).json({
        success: false,
        message: 'Customer name, instrument name, and problem description are required.',
      });
    }

    let warrantyCovered = Boolean(req.body.warrantyCovered);
    let linkedSerial = null;
    if (serialUnitId) {
      linkedSerial = await SerialUnit.findOne(scoped(req, { _id: serialUnitId }));
      mustBelongToShop(linkedSerial, req, 'Serial unit not found.');
      if (linkedSerial.warrantyEndDate && new Date(linkedSerial.warrantyEndDate).getTime() >= Date.now()) {
        warrantyCovered = true;
      }
    }

    const jobNumber = await nextSequentialNumber(RepairJob, 'jobNumber', 'REP');
    const warehouseId = await resolveWarehouseId(warehouse);

    const job = await RepairJob.create({
      jobNumber,
      customer: customer || linkedSerial?.customer || undefined,
      customerName,
      customerPhone,
      serialUnit: linkedSerial?._id,
      serialText: serialText || linkedSerial?.serialNumber,
      instrumentName,
      brand,
      model,
      problemDescription,
      conditionPhotos: Array.isArray(conditionPhotos) ? conditionPhotos : [],
      accessoriesReceived: Array.isArray(accessoriesReceived) ? accessoriesReceived : [],
      warrantyCovered,
      estimateAmount: Number(estimateAmount) || 0,
      labourCharge: Number(labourCharge) || 0,
      totalAmount: Number(labourCharge) || 0,
      assignedTechnician: assignedTechnician || undefined,
      promisedDate: promisedDate || undefined,
      warehouse: warehouseId,
      status: 'received',
      statusHistory: [{ status: 'received', note: 'Job card opened', by: req.user._id }],
      createdBy: req.user._id,
    });

    if (linkedSerial) {
      linkedSerial.status = 'in_repair';
      linkedSerial.currentRepairJob = job._id;
      await linkedSerial.save();
    }

    await createAuditLog(req.user._id, 'create', 'repair_job', job._id, null, {
      jobNumber,
      instrumentName,
      warrantyCovered,
    }, req);

    res.status(201).json({ success: true, data: sanitizeRepair(job.toObject(), req.user) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

exports.updateRepairJob = async (req, res) => {
  try {
    const job = await RepairJob.findOne(scoped(req, { _id: req.params.id }));
    mustBelongToShop(job, req, 'Repair job not found.');

    if (isTechnicianScoped(req.user) && String(job.assignedTechnician) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'You can only update repair jobs assigned to you.' });
    }

    const {
      status,
      statusNote,
      diagnosisNotes,
      estimateAmount,
      estimateApprovedBy,
      assignedTechnician,
      labourCharge,
      promisedDate,
      sale,
    } = req.body;

    if (status && status !== job.status) {
      if (!RepairJob.STATUSES.includes(status)) {
        return res.status(400).json({ success: false, message: `Invalid repair status: ${status}` });
      }
      job.status = status;
      job.statusHistory.push({ status, note: statusNote || '', by: req.user._id });
      if (status === 'approved' && !job.estimateApprovedAt) {
        job.estimateApprovedAt = new Date();
        job.estimateApprovedBy = estimateApprovedBy || req.user.name;
      }
      if (status === 'delivered') {
        job.deliveredAt = new Date();
        if (job.serialUnit) {
          const su = await SerialUnit.findById(job.serialUnit);
          if (su && su.status === 'in_repair') {
            su.status = su.sale ? 'sold' : 'available';
            su.currentRepairJob = undefined;
            await su.save();
          }
        }
      }
      if (status === 'cancelled' && job.serialUnit) {
        const su = await SerialUnit.findById(job.serialUnit);
        if (su && su.status === 'in_repair') {
          su.status = su.sale ? 'sold' : 'available';
          su.currentRepairJob = undefined;
          await su.save();
        }
      }
    }

    if (diagnosisNotes !== undefined) job.diagnosisNotes = diagnosisNotes;
    if (estimateAmount !== undefined) job.estimateAmount = Math.max(0, Number(estimateAmount) || 0);
    if (assignedTechnician !== undefined && !isTechnicianScoped(req.user)) {
      job.assignedTechnician = assignedTechnician || undefined;
    }
    if (labourCharge !== undefined) {
      job.labourCharge = Math.max(0, Number(labourCharge) || 0);
      job.totalAmount = (Number(job.partsTotal) || 0) + job.labourCharge;
    }
    if (promisedDate !== undefined) job.promisedDate = promisedDate || undefined;
    if (sale) job.sale = sale;

    await job.save();
    await createAuditLog(req.user._id, 'update', 'repair_job', job._id, null, {
      jobNumber: job.jobNumber,
      status: job.status,
      totalAmount: job.totalAmount,
    }, req);

    res.json({ success: true, data: sanitizeRepair(job.toObject(), req.user) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

exports.issueRepairPart = async (req, res) => {
  try {
    const { product: productId, quantity, unitPrice } = req.body;
    const qty = Number(quantity);
    if (!productId || !(qty > 0)) {
      return res.status(400).json({ success: false, message: 'Product and positive quantity are required.' });
    }

    const updatedJob = await withOptionalTransaction(async (session) => {
      const job = await RepairJob.findOne(scoped(req, { _id: req.params.id })).session(session || null);
      mustBelongToShop(job, req, 'Repair job not found.');

      if (isTechnicianScoped(req.user) && String(job.assignedTechnician) !== String(req.user._id)) {
        const err = new Error('You can only issue parts on repair jobs assigned to you.');
        err.statusCode = 403;
        throw err;
      }
      if (['delivered', 'cancelled'].includes(job.status)) {
        const err = new Error('Cannot issue parts to a delivered or cancelled repair job.');
        err.statusCode = 400;
        throw err;
      }

      const product = await Product.findOne(scoped(req, { _id: productId })).session(session || null);
      mustBelongToShop(product, req, 'Part product not found.');

      const warehouseId = await resolveWarehouseId(job.warehouse || product.warehouse);
      await changeStock({
        productId: product._id,
        productName: product.name,
        delta: -qty,
        session,
        warehouseId,
        type: 'adjustment_minus',
        reference: job.jobNumber,
        referenceId: job._id,
        userId: req.user._id,
      });

      const price = unitPrice !== undefined ? Number(unitPrice) : Number(product.sellingPrice) || 0;
      const subtotal = Math.round(price * qty * 100) / 100;
      job.parts.push({
        product: product._id,
        productName: product.name,
        sku: product.sku,
        quantity: qty,
        unitCost: Number(product.purchasePrice) || 0,
        unitPrice: price,
        subtotal,
        issuedBy: req.user._id,
      });
      job.partsTotal = job.parts.reduce((s, p) => s + (Number(p.subtotal) || 0), 0);
      job.totalAmount = job.partsTotal + (Number(job.labourCharge) || 0);
      await job.save(sessionOpts(session));

      await createAuditLog(req.user._id, 'update', 'repair_job', job._id, null, {
        jobNumber: job.jobNumber,
        partIssued: product.name,
        qty,
      }, req);

      return job;
    });

    res.json({ success: true, data: sanitizeRepair(updatedJob.toObject(), req.user) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

exports.billRepairJob = async (req, res) => {
  try {
    const paymentMethod = req.body.paymentMethod || 'cash';
    const result = await withOptionalTransaction(async (session) => {
      const job = await RepairJob.findOne(scoped(req, { _id: req.params.id })).session(session || null);
      mustBelongToShop(job, req, 'Repair job not found.');

      if (job.sale) {
        const err = new Error('This repair job has already been billed.');
        err.statusCode = 400;
        throw err;
      }
      if (job.status === 'cancelled') {
        const err = new Error('Cancelled repair jobs cannot be billed.');
        err.statusCode = 400;
        throw err;
      }

      const items = [];
      for (const part of job.parts || []) {
        items.push({
          product: part.product,
          productName: part.productName,
          sku: part.sku,
          quantity: part.quantity,
          unit: 'Pcs',
          unitPrice: part.unitPrice,
          discount: 0,
          vatRate: 0,
          vatAmount: 0,
          subtotal: part.subtotal,
          costPrice: part.unitCost || 0,
        });
      }
      if (Number(job.labourCharge) > 0) {
        items.push({
          productName: `Repair Labour (${job.jobNumber} — ${job.instrumentName})`,
          quantity: 1,
          unit: 'Job',
          unitPrice: Number(job.labourCharge),
          discount: 0,
          vatRate: 0,
          vatAmount: 0,
          subtotal: Number(job.labourCharge),
          costPrice: 0,
        });
      }
      if (!items.length) {
        const err = new Error('Add parts or labour charge before billing this repair job.');
        err.statusCode = 400;
        throw err;
      }

      const total = items.reduce((s, i) => s + (Number(i.subtotal) || 0), 0);
      const isCredit = paymentMethod === 'credit';
      if (isCredit && !job.customer) {
        const err = new Error('Link a customer before billing on credit.');
        err.statusCode = 400;
        throw err;
      }

      const invoiceNumber = await nextInvoiceNumber('INV');
      const [sale] = await Sale.create([{
        invoiceNumber,
        type: 'invoice',
        status: 'completed',
        customer: job.customer || undefined,
        customerName: job.customerName,
        customerPhone: job.customerPhone,
        items,
        subtotal: total,
        discount: 0,
        vatAmount: 0,
        total,
        amountPaid: isCredit ? 0 : total,
        amountDue: isCredit ? total : 0,
        payments: [{ method: paymentMethod, amount: total }],
        isVatBill: false,
        notes: `Repair Job ${job.jobNumber} (${job.instrumentName})`,
        warehouse: job.warehouse,
        createdBy: req.user._id,
      }], sessionOpts(session));

      await postSaleJournal(sale, req.user._id, session);

      job.sale = sale._id;
      job.status = 'delivered';
      job.deliveredAt = new Date();
      job.statusHistory.push({
        status: 'delivered',
        note: `Billed as ${invoiceNumber}`,
        by: req.user._id,
      });
      await job.save(sessionOpts(session));

      if (job.serialUnit) {
        const su = await SerialUnit.findById(job.serialUnit).session(session || null);
        if (su && su.status === 'in_repair') {
          su.status = su.sale ? 'sold' : 'available';
          su.currentRepairJob = undefined;
          await su.save(sessionOpts(session));
        }
      }

      await createAuditLog(req.user._id, 'create', 'sale', sale._id, null, {
        invoiceNumber,
        repairJob: job.jobNumber,
        total,
      }, req);

      return { job, sale };
    });

    res.status(201).json({
      success: true,
      data: {
        job: sanitizeRepair(result.job.toObject(), req.user),
        sale: result.sale,
      },
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

/* ===========================
   INSTRUMENT RENTALS (PHASE 3)
=========================== */

exports.getRentals = async (req, res) => {
  try {
    const query = scoped(req);
    if (req.query.status) query.status = req.query.status;
    const rentals = await Rental.find(query)
      .populate('customer', 'name phone')
      .populate('items.serialUnit', 'serialNumber status')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ success: true, data: rentals });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.createRental = async (req, res) => {
  try {
    const {
      customer,
      customerName,
      customerPhone,
      serialUnitIds,
      dailyRate = 0,
      startDate,
      expectedReturnDate,
      depositAmount = 0,
      handoverChecklist = '',
      handoverNow = false,
      notes,
    } = req.body;

    const ids = Array.isArray(serialUnitIds) ? serialUnitIds.filter(Boolean) : [];
    if (!customerName || !ids.length || !startDate || !expectedReturnDate) {
      return res.status(400).json({
        success: false,
        message: 'Customer name, at least one serial unit, start date, and return date are required.',
      });
    }

    const start = new Date(startDate);
    const end = new Date(expectedReturnDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
      return res.status(400).json({ success: false, message: 'Invalid rental date range.' });
    }

    const rental = await withOptionalTransaction(async (session) => {
      const targetSerialStatus = handoverNow ? 'rented' : 'reserved';
      const rentalItems = [];
      const days = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)));

      for (const sid of ids) {
        const unit = await SerialUnit.findOneAndUpdate(
          scoped(req, { _id: sid, status: { $in: ['available', 'display', 'demo'] } }),
          { $set: { status: targetSerialStatus } },
          { new: true, ...sessionOpts(session) }
        ).populate('product', 'name');
        if (!unit) {
          const err = new Error('One or more selected serial units are not available for rent.');
          err.statusCode = 409;
          throw err;
        }
        rentalItems.push({
          product: unit.product?._id || unit.product,
          productName: unit.product?.name || 'Instrument',
          serialUnit: unit._id,
          serialNumber: unit.serialNumber,
          dailyRate: Number(dailyRate) || 0,
          handoverChecklist,
        });
      }

      const rentalNumber = await nextSequentialNumber(Rental, 'rentalNumber', 'RNT');
      const rentalCharge = rentalItems.reduce((s, i) => s + (Number(i.dailyRate) || 0) * days, 0);
      const [created] = await Rental.create([{
        rentalNumber,
        customer: customer || undefined,
        customerName,
        customerPhone,
        items: rentalItems,
        startDate: start,
        expectedReturnDate: end,
        depositAmount: Number(depositAmount) || 0,
        rentalCharge,
        status: handoverNow ? 'active' : 'reserved',
        notes,
        createdBy: req.user._id,
      }], sessionOpts(session));

      await createAuditLog(req.user._id, 'create', 'rental', created._id, null, {
        rentalNumber,
        units: rentalItems.map((i) => i.serialNumber),
      }, req);

      return created;
    });

    res.status(201).json({ success: true, data: rental });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

exports.handoverRental = async (req, res) => {
  try {
    const rental = await withOptionalTransaction(async (session) => {
      const doc = await Rental.findOne(scoped(req, { _id: req.params.id })).session(session || null);
      mustBelongToShop(doc, req, 'Rental not found.');
      if (doc.status !== 'reserved') {
        const err = new Error(`Only reserved rentals can be handed over (current: ${doc.status}).`);
        err.statusCode = 400;
        throw err;
      }
      doc.status = 'active';
      if (req.body.handoverChecklist) {
        doc.items.forEach((item) => { item.handoverChecklist = req.body.handoverChecklist; });
      }
      await doc.save(sessionOpts(session));
      await SerialUnit.updateMany(
        { _id: { $in: doc.items.map((i) => i.serialUnit) } },
        { $set: { status: 'rented' } },
        sessionOpts(session)
      );
      await createAuditLog(req.user._id, 'update', 'rental', doc._id, null, { status: 'active' }, req);
      return doc;
    });
    res.json({ success: true, data: rental });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

exports.returnRental = async (req, res) => {
  try {
    const { lateFee = 0, damageFee = 0, returnCondition = 'available', notes } = req.body;
    const validConditions = ['available', 'damaged', 'in_repair'];
    const nextCondition = validConditions.includes(returnCondition) ? returnCondition : 'available';

    const rental = await withOptionalTransaction(async (session) => {
      const doc = await Rental.findOne(scoped(req, { _id: req.params.id })).session(session || null);
      mustBelongToShop(doc, req, 'Rental not found.');
      if (!['reserved', 'active', 'overdue'].includes(doc.status)) {
        const err = new Error(`Rental is already ${doc.status}.`);
        err.statusCode = 400;
        throw err;
      }
      doc.actualReturnDate = new Date();
      doc.lateFee = Math.max(0, Number(lateFee) || 0);
      doc.damageFee = Math.max(0, Number(damageFee) || 0);
      doc.depositRefunded = Math.max(0, (Number(doc.depositAmount) || 0) - doc.lateFee - doc.damageFee);
      doc.status = 'returned';
      if (notes) doc.notes = [doc.notes, notes].filter(Boolean).join('\n');
      doc.items.forEach((item) => { item.returnCondition = nextCondition; });
      await doc.save(sessionOpts(session));

      await SerialUnit.updateMany(
        { _id: { $in: doc.items.map((i) => i.serialUnit) } },
        { $set: { status: nextCondition } },
        sessionOpts(session)
      );

      await createAuditLog(req.user._id, 'update', 'rental', doc._id, null, {
        status: 'returned',
        lateFee: doc.lateFee,
        damageFee: doc.damageFee,
        depositRefunded: doc.depositRefunded,
      }, req);
      return doc;
    });

    res.json({ success: true, data: rental });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};
