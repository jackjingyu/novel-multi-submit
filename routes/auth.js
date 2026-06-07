const express = require('express');
const authController = require('../controllers/authController');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();

// 注册
router.get('/register', authController.getRegister);
router.post('/register', authController.postRegister);

// 登录
router.get('/login', authController.getLogin);
router.post('/login', authController.postLogin);

// 退出
router.get('/logout', authController.logout);

// 验证码登录
router.post('/send-login-code', authController.sendLoginCode);
router.post('/login-with-code', authController.loginWithCode);

// 个人中心（已移至 app.js 中直接实现，此处注释避免冲突）
// router.get('/profile', requireLogin, authController.getProfile);
// router.post('/profile', requireLogin, authController.postProfile);

module.exports = router;