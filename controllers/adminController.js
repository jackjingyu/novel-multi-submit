const db = require('../database');
const bcrypt = require('bcryptjs');
const { sendEmail } = require('../services/emailService');
const { generateRandomPassword } = require('../services/passwordService');
const { getFilteredUsers } = require('../utils/dbHelpers');
const XLSX = require('xlsx');

// ==================== 用户管理 ====================
const getUsers = async (req, res) => {
    if (req.session.username !== 'admin') return res.status(403).send('无权限访问');
    
    let page = parseInt(req.query.page) || 1;
    let pageSize = parseInt(req.query.pageSize) || 10;
    if (page < 1) page = 1;
    if (pageSize < 1) pageSize = 20;
    const skip = (page - 1) * pageSize;
    
    let users = await getFilteredUsers(req.query);
    const total = users.length;
    
    const { sortBy, sortOrder } = req.query;
    const order = sortOrder === 'asc' ? 1 : -1;
    if (sortBy === 'username') users.sort((a,b) => order * a.username.localeCompare(b.username));
    else if (sortBy === 'email') users.sort((a,b) => order * a.email.localeCompare(b.email));
    else if (sortBy === 'role') users.sort((a,b) => order * a.role.localeCompare(b.role));
    else if (sortBy === 'status') users.sort((a,b) => order * (a.status || 'unknown').localeCompare(b.status || 'unknown'));
    else if (sortBy === 'isAdmin') users.sort((a,b) => order * (a.isAdmin ? 1 : 0) - (b.isAdmin ? 1 : 0));
    else if (sortBy === 'created_at') users.sort((a,b) => order * (new Date(a.created_at) - new Date(b.created_at)));
    
    const paginatedUsers = users.slice(skip, skip + pageSize);
    
    res.render('admin_users', {
        users: paginatedUsers,
        filters: req.query,
        message: req.query.msg || '',
        pagination: {
            currentPage: page,
            pageSize: pageSize,
            total: total,
            totalPages: Math.ceil(total / pageSize)
        }
    });
};

const exportUsers = async (req, res) => {
    if (req.session.username !== 'admin') return res.status(403).send('无权限访问');
    
    let users = await getFilteredUsers(req.query);
    
    const data = users.map(u => ({
        '用户名': u.username,
        '邮箱': u.email,
        '角色': u.role === 'author' ? '投稿方' : '收稿方',
        '分类': u.category || '无',
        '状态': u.status === 'approved' ? '已通过' : (u.status === 'pending' ? '待审核' : (u.status === 'rejected' ? '已拒绝' : (u.status === 'frozen' ? '已冻结' : '未知'))),
        '管理员': u.isAdmin ? '是' : '否',
        '注册时间': new Date(u.created_at).toLocaleString()
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '用户列表');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Disposition', 'attachment; filename=users.xlsx');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buffer);
};

const freezeUser = async (req, res) => {
    if (req.session.username !== 'admin') return res.status(403).send('无权限访问');
    const userId = req.params.userId;
    const user = await db.findOne(db.users, { _id: userId });
    if (!user) return res.status(404).send('用户不存在');
    await db.update(db.users, { _id: userId }, { $set: { status: 'frozen' } });
    const subject = '您的账号已被冻结 - 多投网';
    const html = `<p>您好 ${user.username}，</p><p>您的账号已被管理员冻结，暂时无法登录。如有疑问，请联系管理员。</p>`;
    await sendEmail(user.email, subject, html).catch(err => console.error('冻结邮件发送失败:', err));
    res.redirect('/admin/users');
};

const unfreezeUser = async (req, res) => {
    if (req.session.username !== 'admin') return res.status(403).send('无权限访问');
    const userId = req.params.userId;
    const user = await db.findOne(db.users, { _id: userId });
    if (!user) return res.status(404).send('用户不存在');
    await db.update(db.users, { _id: userId }, { $set: { status: 'approved' } });
    const subject = '您的账号已解冻 - 多投网';
    const html = `<p>您好 ${user.username}，</p><p>您的账号已被管理员解冻，现在可以正常登录了。</p>`;
    await sendEmail(user.email, subject, html).catch(err => console.error('解冻邮件发送失败:', err));
    res.redirect('/admin/users');
};

const resetPassword = async (req, res) => {
    if (req.session.username !== 'admin') return res.status(403).send('无权限访问');
    const userId = req.params.userId;
    const user = await db.findOne(db.users, { _id: userId });
    if (!user) return res.status(404).send('用户不存在');

    const newPassword = generateRandomPassword();
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await db.update(db.users, { _id: userId }, { $set: { password: hashedPassword } });

    const emailSubject = '您的密码已被重置 - 多投网';
    const emailHtml = `<p>您好 ${user.username}，</p><p>管理员已为您重置了登录密码。</p><p><strong>新密码：${newPassword}</strong></p><p>请登录后尽快修改密码。</p><p>感谢使用多投网！</p>`;
    await sendEmail(user.email, emailSubject, emailHtml).catch(err => console.error('重置密码邮件发送失败:', err));

    res.redirect('/admin/users?msg=success');
};

const approveUser = async (req, res) => {
    if (req.session.username !== 'admin') return res.status(403).send('无权限访问');
    const userId = req.params.userId;
    const user = await db.findOne(db.users, { _id: userId });
    if (!user) return res.status(404).send('用户不存在');
    if (user.status === 'approved') return res.send('用户已是通过状态');
    
    await db.update(db.users, { _id: userId }, { 
        $set: { status: 'approved' }
    });
    const subject = '您的账号已通过审核 - 多投网';
    const html = `<p>您好 ${user.username}，</p><p>您的账号已通过管理员审核，现在可以登录使用了。</p><p>感谢支持！</p>`;
    await sendEmail(user.email, subject, html).catch(err => console.error('审核通过邮件发送失败:', err));
    res.redirect('/admin/users');
};

const rejectUser = async (req, res) => {
    if (req.session.username !== 'admin') return res.status(403).send('无权限访问');
    const userId = req.params.userId;
    const user = await db.findOne(db.users, { _id: userId });
    if (!user) return res.status(404).send('用户不存在');
    if (user.status === 'rejected') return res.send('用户已是被拒绝状态');
    await db.update(db.users, { _id: userId }, { $set: { status: 'rejected' } });
    const subject = '您的账号审核未通过 - 多投网';
    const html = `<p>您好 ${user.username}，</p><p>很遗憾，您的账号未通过管理员审核。如有疑问，请联系管理员。</p>`;
    await sendEmail(user.email, subject, html).catch(err => console.error('审核拒绝邮件发送失败:', err));
    res.redirect('/admin/users');
};

// ==================== 统计 ====================
const getStatistics = async (req, res) => {
    try {
        const { userType, startDate, endDate, submissionStatus, page = 1, pageSize = 20 } = req.query;
        let currentPage = parseInt(page) || 1;
        let size = parseInt(pageSize) || 20;
        if (currentPage < 1) currentPage = 1;
        if (size < 1) size = 20;
        const skip = (currentPage - 1) * size;

        let userQuery = {};
        if (userType && userType !== 'all') userQuery.role = userType;
        let users = await db.find(db.users, userQuery);

        let start = startDate ? new Date(startDate) : null;
        let end = endDate ? new Date(endDate) : null;
        if (end) end.setHours(23, 59, 59, 999);

        let allSubmissions = await db.find(db.submissions, {});
        let allNovels = await db.find(db.novels, {});

        let filteredSubmissions = allSubmissions;
        if (start || end) {
            filteredSubmissions = allSubmissions.filter(sub => {
                const subTime = new Date(sub.submission_time);
                if (start && subTime < start) return false;
                if (end && subTime > end) return false;
                return true;
            });
        }

        let authorStats = [];
        const authors = users.filter(u => u.role === 'author');
        for (let author of authors) {
            const authorNovels = allNovels.filter(n => n.author_id.toString() === author._id.toString());
            let submissionCount = 0;
            for (let novel of authorNovels) {
                const subs = filteredSubmissions.filter(sub => sub.novel_id.toString() === novel._id.toString());
                submissionCount += subs.length;
            }
            authorStats.push({ username: author.username, email: author.email, role: 'author', count: submissionCount });
        }

        let publisherStats = [];
        const publishers = users.filter(u => u.role === 'publisher');
        for (let publisher of publishers) {
            const received = filteredSubmissions.filter(sub => sub.publisher_id.toString() === publisher._id.toString());
            const accepted = received.filter(sub => sub.status === 'accepted').length;
            const rejected = received.filter(sub => sub.status === 'rejected').length;
            const pending = received.filter(sub => sub.status === 'pending').length;
            const withdrawn = received.filter(sub => sub.status === 'withdrawn').length;
            const total = received.length;
            let displayCount = total;
            if (submissionStatus === 'accepted') displayCount = accepted;
            else if (submissionStatus === 'rejected') displayCount = rejected;
            else if (submissionStatus === 'pending') displayCount = pending;
            else if (submissionStatus === 'withdrawn') displayCount = withdrawn;

            publisherStats.push({
                username: publisher.username, email: publisher.email, role: 'publisher',
                total, accepted, rejected, pending, withdrawn, displayCount
            });
        }

        if (userType === 'author' || (userType === 'all' && authors.length)) authorStats.sort((a,b) => b.count - a.count);
        if (userType === 'publisher' || (userType === 'all' && publishers.length)) {
            if (submissionStatus && submissionStatus !== 'all') publisherStats.sort((a,b) => b.displayCount - a.displayCount);
            else publisherStats.sort((a,b) => b.total - a.total);
        }

        if (userType === 'author') {
            authorStats = authorStats.slice(skip, skip + size);
        } else if (userType === 'publisher') {
            publisherStats = publisherStats.slice(skip, skip + size);
        } else {
            if (authorStats.length > 100) authorStats = authorStats.slice(0, 100);
            if (publisherStats.length > 100) publisherStats = publisherStats.slice(0, 100);
        }

        res.render('admin_statistics', {
            authorStats: (userType === 'author' || userType === 'all') ? authorStats : [],
            publisherStats: (userType === 'publisher' || userType === 'all') ? publisherStats : [],
            filters: { userType: userType || 'all', startDate: startDate || '', endDate: endDate || '', submissionStatus: submissionStatus || 'all' },
            pagination: (userType !== 'all') ? { currentPage, pageSize: size, total: (userType === 'author' ? authorStats.length : publisherStats.length), totalPages: Math.ceil((userType === 'author' ? authorStats.length : publisherStats.length) / size) } : null,
            listType: userType === 'author' ? 'author' : 'publisher'
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('统计失败: ' + err.message);
    }
};

const exportStatistics = async (req, res) => {
    try {
        const XLSX = require('xlsx');
        const { userType, startDate, endDate, submissionStatus } = req.query;

        let userQuery = {};
        if (userType && userType !== 'all') userQuery.role = userType;
        let users = await db.find(db.users, userQuery);

        let start = startDate ? new Date(startDate) : null;
        let end = endDate ? new Date(endDate) : null;
        if (end) end.setHours(23, 59, 59, 999);

        let allSubmissions = await db.find(db.submissions, {});
        let allNovels = await db.find(db.novels, {});

        let filteredSubmissions = allSubmissions;
        if (start || end) {
            filteredSubmissions = allSubmissions.filter(sub => {
                const subTime = new Date(sub.submission_time);
                if (start && subTime < start) return false;
                if (end && subTime > end) return false;
                return true;
            });
        }

        let authorStats = [];
        const authors = users.filter(u => u.role === 'author');
        for (let author of authors) {
            const authorNovels = allNovels.filter(n => n.author_id.toString() === author._id.toString());
            let submissionCount = 0;
            for (let novel of authorNovels) {
                const subs = filteredSubmissions.filter(sub => sub.novel_id.toString() === novel._id.toString());
                submissionCount += subs.length;
            }
            authorStats.push({ '用户名': author.username, '邮箱': author.email, '投稿次数': submissionCount });
        }

        let publisherStats = [];
        const publishers = users.filter(u => u.role === 'publisher');
        for (let publisher of publishers) {
            const received = filteredSubmissions.filter(sub => sub.publisher_id.toString() === publisher._id.toString());
            const accepted = received.filter(sub => sub.status === 'accepted').length;
            const rejected = received.filter(sub => sub.status === 'rejected').length;
            const pending = received.filter(sub => sub.status === 'pending').length;
            const withdrawn = received.filter(sub => sub.status === 'withdrawn').length;
            const total = received.length;
            publisherStats.push({
                '用户名': publisher.username, '邮箱': publisher.email,
                '总计': total, '已接受': accepted, '已拒绝': rejected, '待定': pending, '已撤稿': withdrawn
            });
        }

        if (userType === 'author') authorStats.sort((a,b) => b['投稿次数'] - a['投稿次数']);
        else if (userType === 'publisher') {
            if (submissionStatus && submissionStatus !== 'all') {
                const statusKey = submissionStatus === 'accepted' ? '已接受' :
                                  submissionStatus === 'rejected' ? '已拒绝' :
                                  submissionStatus === 'pending' ? '待定' : '已撤稿';
                publisherStats.sort((a,b) => b[statusKey] - a[statusKey]);
            } else publisherStats.sort((a,b) => b['总计'] - a['总计']);
        } else {
            authorStats.sort((a,b) => b['投稿次数'] - a['投稿次数']);
            publisherStats.sort((a,b) => b['总计'] - a['总计']);
        }

        const wb = XLSX.utils.book_new();
        if (userType === 'all' || userType === 'author') {
            const wsAuthor = XLSX.utils.json_to_sheet(authorStats);
            XLSX.utils.book_append_sheet(wb, wsAuthor, '投稿方统计');
        }
        if (userType === 'all' || userType === 'publisher') {
            const wsPublisher = XLSX.utils.json_to_sheet(publisherStats);
            XLSX.utils.book_append_sheet(wb, wsPublisher, '收稿方统计');
        }

        const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
        res.setHeader('Content-Disposition', 'attachment; filename=statistics.xlsx');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.send(buffer);
    } catch (err) {
        console.error(err);
        res.status(500).send('导出失败: ' + err.message);
    }
};

module.exports = {
    getUsers,
    exportUsers,
    freezeUser,
    unfreezeUser,
    resetPassword,
    approveUser,
    rejectUser,
    getStatistics,
    exportStatistics
};