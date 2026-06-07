const fs = require('fs');
const bcrypt = require('bcryptjs');
const db = require('../database');
const { sendEmail } = require('../services/emailService');
const { isStrongPassword, generateRandomPassword } = require('../services/passwordService');
const { encodeOriginalName } = require('../services/fileService');
const path = require('path');

// 生成6位数字验证码
function generateVerificationCode() {
    return Math.floor(100000 + Math.random() * 900000).toString();
}

// ==================== 注册 ====================
const getRegister = (req, res) => {
    res.render('register');
};

const postRegister = async (req, res) => {
    const { username, password, email, role, category } = req.body;
    if (!username || !password || !email || !role) {
        return res.send('请填写完整信息（用户名、密码、邮箱、角色）');
    }
    if (role === 'publisher' && !category) return res.send('请选择收稿方分类');
    const emailRegex = /^[^\s@]+@([^\s@.,]+\.)+[^\s@.,]{2,}$/;
    if (!emailRegex.test(email)) return res.send('邮箱格式不正确');
    try {
        const existingUsername = await db.findOne(db.users, { username });
        if (existingUsername) return res.send('该用户名已被注册');
        if (role === 'publisher') {
            const existingUsername = await db.findOne(db.users, { username, role: 'publisher' });
            if (existingUsername) return res.send('该收稿方名称已被注册');
        }
        if (!isStrongPassword(password)) {
            return res.send('密码必须至少8位，且包含大写字母、数字和标点符号');
        }
        const hashedPassword = await bcrypt.hash(password, 10);
        const status = role === 'author' ? 'approved' : 'pending';
        await db.insert(db.users, {
            username, password: hashedPassword, email, role,
            category: role === 'publisher' ? category : null,
            status: status,
            created_at: new Date()
        });

        if (role === 'publisher') {
            const adminEmail = 'duotouwang@163.com';
            const adminSubject = '新的收稿方注册申请';
            const adminHtml = `
                <p>有新的收稿方申请注册：</p>
                <ul>
                    <li>用户名：${username}</li>
                    <li>邮箱：${email}</li>
                    <li>分类：${category}</li>
                    <li>注册时间：${new Date().toLocaleString()}</li>
                </ul>
                <p>请登录后台审核：<a href="http://localhost:3000/admin/users">用户管理</a></p>
            `;
            sendEmail(adminEmail, adminSubject, adminHtml).catch(err => console.error('管理员通知邮件发送失败:', err));
            res.send('注册成功！您的账号需要管理员审核，请耐心等待邮件通知。');
        } else {
            res.redirect('/login');
        }
    } catch (err) {
        console.error(err);
        res.send('注册失败: ' + err.message);
    }
};

// ==================== 登录 ====================
const getLogin = (req, res) => {
    res.render('login');
};

const postLogin = async (req, res) => {
    const { login, password } = req.body;
    if (!login || !password) return res.send('请填写用户名和密码');
    const user = await db.findOne(db.users, { username: login });
    if (!user) return res.send('用户名不存在');
    if (!await bcrypt.compare(password, user.password)) return res.send('密码错误');

    const userStatus = user.status || 'approved';
    if (userStatus !== 'approved') {
        if (userStatus === 'pending') return res.send('您的账号正在审核中，请耐心等待管理员审核通过后再登录。');
        if (userStatus === 'rejected') return res.send('您的账号已被拒绝，如有疑问请联系管理员。');
        if (userStatus === 'frozen') return res.send('您的账号已被冻结，请联系管理员解冻。');
        return res.send('账号状态异常，无法登录。');
    }

    req.session.userId = user._id;
    req.session.username = user.username;
    req.session.role = user.role;
    req.session.category = user.category;
    if (user.role === 'author') res.redirect('/author/dashboard');
    else if (user.role === 'publisher') res.redirect('/publisher/dashboard');
    else res.redirect('/dashboard');
};

const logout = (req, res) => {
    req.session.destroy();
    res.redirect('/');
};

// ==================== 验证码登录 ====================
const sendLoginCode = async (req, res) => {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: '邮箱不能为空' });
    const user = await db.findOne(db.users, { email });
    if (!user) return res.status(404).json({ error: '该邮箱未注册' });
    
    await db.remove(db.verificationCodes, { email, used: false }, { multi: true });
    
    const code = generateVerificationCode();
    const expires_at = new Date(Date.now() + 5 * 60 * 1000);
    await db.insert(db.verificationCodes, {
        email,
        code,
        expires_at,
        used: false,
        created_at: new Date()
    });
    
    const subject = '多投网 - 登录验证码';
    const html = `<p>您好，您的登录验证码是：<strong style="font-size: 24px;">${code}</strong></p><p>验证码有效期为5分钟，请勿泄露给他人。</p>`;
    await sendEmail(email, subject, html).catch(err => console.error('验证码邮件发送失败:', err));
    
    res.json({ success: true, message: '验证码已发送至您的邮箱' });
};

const loginWithCode = async (req, res) => {
    const { email, code } = req.body;
    if (!email || !code) return res.status(400).json({ error: '邮箱和验证码不能为空' });
    
    const record = await db.findOne(db.verificationCodes, {
        email,
        code,
        used: false,
        expires_at: { $gt: new Date() }
    });
    if (!record) return res.status(401).json({ error: '验证码无效或已过期' });
    
    await db.update(db.verificationCodes, { _id: record._id }, { $set: { used: true } });
    
    const user = await db.findOne(db.users, { email });
    if (!user) return res.status(404).json({ error: '用户不存在' });
    
    if (user.status === 'pending') return res.status(403).json({ error: '账号正在审核中，请耐心等待' });
    if (user.status === 'rejected') return res.status(403).json({ error: '账号已被拒绝，请联系管理员' });
    if (user.status === 'frozen') return res.status(403).json({ error: '账号已被冻结，请联系管理员解冻' });
    
    req.session.userId = user._id;
    req.session.username = user.username;
    req.session.role = user.role;
    req.session.category = user.category;
    
    let redirect = '/';
    if (user.role === 'author') redirect = '/author/dashboard';
    else if (user.role === 'publisher') redirect = '/publisher/dashboard';
    
    res.json({ success: true, redirect });
};

// ==================== 个人中心 ====================
const getProfile = async (req, res) => {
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
};

const postProfile = async (req, res) => {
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
};

// ==================== 投稿方面板 ====================
const getDashboard = async (req, res) => {
    const publishers = await db.find(db.users, { role: 'publisher', status: 'approved' });
    res.render('author_dashboard', { publishers });
};

// ==================== 获取投稿记录 API ====================
const getSubmissions = async (req, res) => {
    const authorId = req.session.userId;
    try {
        const novels = await db.find(db.novels, { author_id: authorId });
        if (novels.length === 0) {
            return res.json({ submissions: [] });
        }
        const novelIds = novels.map(n => n._id);
        const submissions = await db.find(db.submissions, { novel_id: { $in: novelIds } });
        const result = [];
        for (let sub of submissions) {
            const novel = novels.find(n => n._id.toString() === sub.novel_id.toString());
            if (!novel) continue;
            const publisher = await db.findOne(db.users, { _id: sub.publisher_id });
            result.push({
                id: sub._id,
                novel_title: novel.title,
                publisher_name: publisher ? publisher.username : '未知',
                submission_time: sub.submission_time,
                status: sub.status
            });
        }
        res.json({ submissions: result });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: '获取投稿记录失败' });
    }
};

// ==================== 提交小说（关键修复：存储 original_name_base64） ====================
const submitNovel = async (req, res) => {
    const authorId = req.session.userId;
    const { title, description, genre, publishers } = req.body;
    const file = req.file;

    if (!title || !description || !genre || !publishers || publishers.length === 0) {
        return res.send('请完整填写信息并至少选择一家收稿方');
    }
    if (!file) return res.send('请上传作品文件');
    if (file.size > 10 * 1024 * 1024) return res.send('文件不能超过10MB');

    let publisherIds = Array.isArray(publishers) ? publishers : [publishers];

    let novel = await db.findOne(db.novels, { author_id: authorId, title: title });
    let existingSubmissionsCount = 0;
    if (novel) {
        const existingSubs = await db.find(db.submissions, { novel_id: novel._id, status: { $ne: 'withdrawn' } });
        existingSubmissionsCount = existingSubs.length;
    }
    const totalAfterSubmit = existingSubmissionsCount + publisherIds.length;
    if (totalAfterSubmit > 5) {
        return res.send(`该作品累计最多投5家收稿方（当前已投${existingSubmissionsCount}家，本次选择${publisherIds.length}家，超过限制）`);
    }



    // 存储文件名 Base64 编码
    const novelData = {
        author_id: authorId,
        title,
        description,
        genre,
        file_path: file.path,
        original_name_base64: encodeOriginalName(file.originalname),
        original_name: file.originalname,
        upload_time: new Date()
    };

    if (!novel) {
        novel = await db.insert(db.novels, novelData);
    } else {
        await db.update(db.novels, { _id: novel._id }, { $set: novelData });
    }

    const createdSubmissions = [];
    for (let pubId of publisherIds) {
        const publisher = await db.findOne(db.users, { _id: pubId, role: 'publisher', status: 'approved' });
        if (!publisher) continue;
        const submission = {
            novel_id: novel._id,
            publisher_id: pubId,
            submission_time: new Date(),
            status: 'pending',
            downloaded: false
        };
        const newSub = await db.insert(db.submissions, submission);
        createdSubmissions.push(newSub);

        // 构建附件
        const attachments = [];
        if (novel.file_path && fs.existsSync(novel.file_path)) {
            const originalName = novel.original_name || `submission_${Date.now()}${path.extname(novel.file_path)}`;
            attachments.push({
                filename: originalName,
                path: novel.file_path
            });
        }

        const subject = `新投稿：《${title}》`;
        const html = `<p>您好 ${publisher.username}，您收到了一篇新投稿：《${title}》。</p>
                      <p>作品附件已随本邮件发送，请查收。您也可以登录系统后台查看和处理。</p>
                      <p>感谢您的支持！</p>`;
        sendEmail(publisher.email, subject, html, attachments).catch(err => console.error('通知收稿方邮件失败:', err));
    }

    if (createdSubmissions.length === 0) {
        return res.send('投稿失败：没有有效的收稿方');
    }

    res.redirect('/author/dashboard');
};

// ==================== 撤稿 ====================
const withdrawSubmission = async (req, res) => {
    const submissionId = req.params.submissionId;
    const authorId = req.session.userId;
    try {
        const submission = await db.findOne(db.submissions, { _id: submissionId });
        if (!submission) return res.status(404).send('投稿记录不存在');
        const novel = await db.findOne(db.novels, { _id: submission.novel_id });
        if (!novel || novel.author_id.toString() !== authorId) {
            return res.status(403).send('无权限撤稿');
        }
        if (submission.status !== 'pending') {
            return res.send('只有待定状态的稿件才能撤稿');
        }
        if (submission.downloaded) {
            return res.send('稿件已被收稿方下载，正在阅读中，无法撤稿');
        }
        await db.update(db.submissions, { _id: submissionId }, { $set: { status: 'withdrawn', updated_time: new Date() } });
        const publisher = await db.findOne(db.users, { _id: submission.publisher_id });
        if (publisher && publisher.email) {
            const subject = `稿件《${novel.title}》已被作者撤稿`;
            const html = `<p>您好 ${publisher.username}，作者已撤回了投稿《${novel.title}》，您无需再处理。</p>`;
            await sendEmail(publisher.email, subject, html).catch(err => console.error('撤稿通知邮件失败:', err));
        }
        res.redirect('/author/dashboard');
    } catch (err) {
        console.error(err);
        res.status(500).send('撤稿失败');
    }
};

module.exports = {
    getRegister,
    postRegister,
    getLogin,
    postLogin,
    logout,
    sendLoginCode,
    loginWithCode,
    getProfile,
    postProfile,
    getDashboard,
    getSubmissions,
    submitNovel,
    withdrawSubmission
};