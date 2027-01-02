const express = require('express');
const router = express.Router();
const musicController = require('../controllers/musicController');
const { protect, authorize, requireShopTenant } = require('../middleware/auth');
const { requireModule } = require('../middleware/requireModule');

router.use(protect, requireShopTenant);

// Serial units & warranty lookup
router.get('/serials', requireModule('serials'), authorize('product:read', 'serial:manage', 'pos:access'), musicController.getSerialUnits);
router.post('/serials', requireModule('serials'), authorize('product:create', 'serial:manage', 'purchase:create'), musicController.createSerialUnits);
router.patch('/serials/:id', requireModule('serials'), authorize('product:edit', 'serial:manage', 'stock:adjust'), musicController.updateSerialUnitStatus);

router.get('/warranty/lookup', requireModule('warranty'), authorize('product:read', 'invoice:read', 'repair:read', 'serial:manage'), musicController.lookupWarranty);
router.get('/warranty/claims', requireModule('warranty'), authorize('product:read', 'serial:manage', 'repair:read'), musicController.getWarrantyClaims);
router.post('/warranty/claims', requireModule('warranty'), authorize('serial:manage', 'repair:create', 'invoice:create'), musicController.createWarrantyClaim);
router.patch('/warranty/claims/:id', requireModule('warranty'), authorize('serial:manage', 'repair:update'), musicController.updateWarrantyClaim);

// Repair job cards
router.get('/technicians', requireModule('repairs'), authorize('repair:read', 'repair:assign', 'repair:create'), musicController.getTechnicians);
router.get('/repairs', requireModule('repairs'), authorize('repair:read', 'repair:create', 'repair:update'), musicController.getRepairJobs);
router.get('/repairs/:id', requireModule('repairs'), authorize('repair:read', 'repair:create', 'repair:update'), musicController.getRepairJob);
router.post('/repairs', requireModule('repairs'), authorize('repair:create', 'pos:access', 'invoice:create'), musicController.createRepairJob);
router.patch('/repairs/:id', requireModule('repairs'), authorize('repair:update', 'repair:assign'), musicController.updateRepairJob);
router.post('/repairs/:id/parts', requireModule('repairs'), authorize('repair:parts', 'repair:update'), musicController.issueRepairPart);
router.post('/repairs/:id/bill', requireModule('repairs'), authorize('invoice:create', 'pos:access', 'repair:assign'), musicController.billRepairJob);

// Instrument rentals
router.get('/rentals', requireModule('rentals'), authorize('pos:access', 'invoice:read', 'serial:manage'), musicController.getRentals);
router.post('/rentals', requireModule('rentals'), authorize('pos:access', 'invoice:create', 'serial:manage'), musicController.createRental);
router.post('/rentals/:id/handover', requireModule('rentals'), authorize('pos:access', 'invoice:create', 'serial:manage'), musicController.handoverRental);
router.post('/rentals/:id/return', requireModule('rentals'), authorize('pos:access', 'invoice:create', 'serial:manage'), musicController.returnRental);

module.exports = router;
