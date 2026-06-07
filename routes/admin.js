const express = require('express');
const adminController = require('../controllers/adminController');
const { requireLogin, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// 用户管理
router.get('/users', requireLogin, requireAdmin, adminController.getUsers);
router.get('/users/export', requireLogin, requireAdmin, adminController.exportUsers);
router.post('/freeze-user/:userId', requireLogin, requireAdmin, adminController.freezeUser);
router.post('/unfreeze-user/:userId', requireLogin, requireAdmin, adminController.unfreezeUser);
router.post('/reset-password/:userId', requireLogin, requireAdmin, adminController.resetPassword);
router.post('/approve-user/:userId', requireLogin, requireAdmin, adminController.approveUser);
router.post('/reject-user/:userId', requireLogin, requireAdmin, adminController.rejectUser);

// 统计
router.get('/statistics', requireLogin, requireAdmin, adminController.getStatistics);
router.get('/statistics/export', requireLogin, requireAdmin, adminController.exportStatistics);

module.exports = router;