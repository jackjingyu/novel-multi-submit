const express = require('express');
const session = require('express-session');
const path = require('path');
const expressLayouts = require('express-ejs-layouts');
const db = require('./database');
const bcrypt = require('bcryptjs');
const { SESSION_SECRET, PORT } = require('./config/constants');
const setLocals = require('./middleware/locals');
const { deleteOldFiles } = require('./services/fileService');
const { requireLogin } = require('./middleware/auth');
const { isStrongPassword } = require('./services/passwordService');

// 引入路由模块
const indexRouter = require('./routes/index');
const authRouter = require('./routes/auth');
const authorRouter = require('./routes/author');
const publisherRouter = require('./routes/publisher');
const adminRouter = require('./routes/admin');

const app = express();

// ==================== 中间件 ====================
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static('public'));
app.use(session({
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: true,
    cookie: { secure: false, maxAge: 24 * 60 * 60 * 1000 }
}));
app.use(expressLayouts);
app.set('layout', 'layout');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(setLocals);

// ==================== 测试路由 ====================
app.get('/test', (req, res) => {
    res.send('路由测试成功！');
});

// ==================== 个人中心路由 ====================
app.get('/profile', requireLogin, async (req, res) => {
    const user = await db.findOne(db.users, { _id: req.session.userId });
    if (!user) return res.redirect('/login');
    res.render('profile', {
        profileUser: {
            username: user.username,
            email: user.email,
            role: user.role,
            bio: user.bio || ''
        },
        success: req.query.success === '1'
    });
});

app.post('/profile', requireLogin, async (req, res) => {
    const { username, email, oldPassword, newPassword, bio } = req.body;
    const userId = req.session.userId;
    const user = await db.findOne(db.users, { _id: userId });
    if (!user) return res.redirect('/login');
    const valid = await bcrypt.compare(oldPassword, user.password);
    if (!valid) return res.send('当前密码错误');
    if (email !== user.email) {
        const existingEmail = await db.findOne(db.users, { email, _id: { $ne: userId } });
        if (existingEmail) return res.send('该邮箱已被其他用户注册');
    }
    if (username !== user.username && user.role === 'publisher') {
        const existingUsername = await db.findOne(db.users, { username, role: 'publisher', _id: { $ne: userId } });
        if (existingUsername) return res.send('该收稿方名称已被使用');
    }
    const update = { username, email };
    if (bio !== undefined) {
        update.bio = (bio || '').trim();
    }
    if (newPassword && newPassword.trim() !== '') {
        if (!isStrongPassword(newPassword)) {
            return res.send('新密码必须至少8位，且包含大写字母、数字和标点符号');
        }
        update.password = await bcrypt.hash(newPassword, 10);
    }
    await db.update(db.users, { _id: userId }, { $set: update });
    req.session.username = username;
    res.redirect('/profile?success=1');
});

// ==================== 挂载路由 ====================
app.use('/', indexRouter);
app.use('/', authRouter);
app.use('/author', authorRouter);
app.use('/publisher', publisherRouter);
app.use('/admin', adminRouter);

// ==================== 启动定时任务 ====================
const scheduleDailyCleanup = () => {
    const now = new Date();
    const night = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 3, 0, 0);
    const msUntil3AM = night > now ? night - now : night + 86400000 - now;
    setTimeout(() => {
        deleteOldFiles();
        setInterval(deleteOldFiles, 24 * 60 * 60 * 1000);
    }, msUntil3AM);
};
scheduleDailyCleanup();

// ==================== 启动服务器 ====================
app.listen(PORT, () => console.log(`服务器运行在 http://localhost:${PORT}`));