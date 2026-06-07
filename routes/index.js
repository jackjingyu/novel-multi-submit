const express = require('express');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();

// 首页
router.get('/', (req, res) => {
    if (req.session.userId) {
        if (req.session.role === 'author') return res.redirect('/author/dashboard');
        if (req.session.role === 'publisher') return res.redirect('/publisher/dashboard');
        return res.redirect('/dashboard');
    }
    res.render('index');
});

// 通用仪表盘（需要登录）
router.get('/dashboard', requireLogin, (req, res) => {
    res.render('dashboard');
});

module.exports = router;