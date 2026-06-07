const express = require('express');
const authorController = require('../controllers/authorController');
const { requireLogin, requireRole } = require('../middleware/auth');
const { upload } = require('../middleware/upload');

const router = express.Router();

// 投稿方面板
router.get('/dashboard', requireLogin, requireRole('author'), authorController.getDashboard);

// 投稿记录API
router.get('/api/submissions', requireLogin, requireRole('author'), authorController.getSubmissions);

// 投稿处理
router.post('/submit', requireLogin, requireRole('author'), upload.single('novel_file'), authorController.submitNovel);

// 撤稿
router.post('/withdraw/:submissionId', requireLogin, requireRole('author'), authorController.withdrawSubmission);

module.exports = router;