const express = require('express');
const publisherController = require('../controllers/publisherController');
const { requireLogin, requireRole } = require('../middleware/auth');

const router = express.Router();

// 收稿方控制台
router.get('/dashboard', requireLogin, requireRole('publisher'), publisherController.getDashboard);

// 收件箱 API
router.get('/api/inbox', requireLogin, requireRole('publisher'), publisherController.getInbox);

// 接受稿件
router.post('/accept/:submissionId', requireLogin, requireRole('publisher'), publisherController.acceptSubmission);

// 拒绝稿件
router.post('/reject/:submissionId', requireLogin, requireRole('publisher'), publisherController.rejectSubmission);

// 下载稿件
router.get('/download/:submissionId', requireLogin, requireRole('publisher'), publisherController.downloadSubmission);

module.exports = router;