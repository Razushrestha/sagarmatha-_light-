const express = require('express');
const multer = require('multer');
const { protect, authorize, requireShopTenant } = require('../middleware/auth');
const saleController = require('../controllers/saleController');

const router = express.Router();
const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

router.use(protect, requireShopTenant);

// Static paths first. Never place these after /:id
router.get('/dashboard', authorize('reports:view', 'pos:access', 'invoice:read'), saleController.getDashboardStats);
router.get('/next-token', authorize('pos:access', 'invoice:create'), saleController.nextToken);
router.get('/held', authorize('pos:access', 'invoice:read'), saleController.getHeldSales);
router.get('/returns', authorize('invoice:read', 'pos:access'), saleController.getReturns);
router.post('/returns/bulk-delete', authorize('invoice:delete', 'invoice:create', 'pos:access'), saleController.bulkDeleteSaleReturns);
router.post('/returns/batch', authorize('invoice:create', 'pos:access'), saleController.createReturnsBatch);
router.get('/returns/:returnId', authorize('invoice:read', 'pos:access'), saleController.getReturn);
router.delete('/returns/:returnId', authorize('invoice:delete', 'invoice:create', 'pos:access'), saleController.deleteSaleReturn);
router.get('/', authorize('invoice:read', 'pos:access'), saleController.getSales);
router.post('/', authorize('invoice:create', 'pos:access'), saleController.createSale);
router.get('/:id', authorize('invoice:read', 'pos:access'), saleController.getSale);
router.post('/:id/whatsapp', authorize('invoice:read', 'pos:access', 'invoice:create'), pdfUpload.single('pdf'), saleController.sendSaleWhatsApp);
router.post('/:id/convert', authorize('invoice:create', 'pos:access'), saleController.convertToSale);
router.post('/:id/return', authorize('invoice:create', 'pos:access'), saleController.createReturn);
router.post('/:id/split', authorize('pos:access', 'invoice:create'), saleController.splitSale);
router.put('/:id/complete', authorize('pos:access', 'invoice:create'), saleController.completeHeldSale);
router.put('/:id', authorize('invoice:edit', 'invoice:create', 'pos:access'), saleController.updateSale);
router.delete('/:id', authorize('invoice:delete', 'invoice:create', 'pos:access'), saleController.deleteSale);

module.exports = router;
