const express = require('express');
const { protect, authorize, requireShopTenant } = require('../middleware/auth');
const payrollController = require('../controllers/payrollController');

const router = express.Router();
router.use(protect, requireShopTenant);

router.get('/', authorize('users:manage', 'accounting:read'), payrollController.list);
router.post('/', authorize('users:manage', 'accounting:write'), payrollController.pay);

module.exports = router;
