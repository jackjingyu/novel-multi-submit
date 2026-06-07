const express = require('express');
const activityController = require('../controllers/activityController');

const router = express.Router();

// 征文活动前台
router.get('/activities', activityController.getActivities);
router.get('/activity/:id', activityController.getActivityDetail);

module.exports = router;