const path = require('path');
const fs = require('fs');
const iconv = require('iconv-lite');
const db = require('../database');
const { sendEmail } = require('../services/emailService');
const { decodeOriginalName } = require('../services/fileService');

// 计算 N 个工作日后的日期（保留备用）
function addWorkingDays(startDate, days) {
    let result = new Date(startDate);
    let added = 0;
    while (added < days) {
        result.setDate(result.getDate() + 1);
        const dayOfWeek = result.getDay();
        if (dayOfWeek !== 0 && dayOfWeek !== 6) added++;
    }
    return result;
}

// 收稿方控制台
const getDashboard = async (req, res) => {
    const user = await db.findOne(db.users, { _id: req.session.userId });
    res.render('publisher_dashboard', { balance: user.balance || 0 });
};

// 收件箱 API（保持不变）
const getInbox = async (req, res) => {
    const publisherId = req.session.userId;
    try {
        let page = parseInt(req.query.page) || 1;
        let pageSize = parseInt(req.query.pageSize) || 10;
        if (page < 1) page = 1;
        if (pageSize < 1) pageSize = 20;
        const skip = (page - 1) * pageSize;

        const titleFilter = req.query.title || '';
        const authorFilter = req.query.author || '';
        const statusFilter = req.query.status || '';
        const startDate = req.query.startDate ? new Date(req.query.startDate) : null;
        const endDate = req.query.endDate ? new Date(req.query.endDate) : null;
        const sortBy = req.query.sortBy || 'submission_time';
        const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;

        let submissionsRaw = await db.find(db.submissions, { publisher_id: publisherId });
        let processed = [];
        for (let sub of submissionsRaw) {
            const novel = await db.findOne(db.novels, { _id: sub.novel_id });
            if (!novel) continue;
            const author = await db.findOne(db.users, { _id: novel.author_id });
            if (!author) continue;

            if (titleFilter && !novel.title.toLowerCase().includes(titleFilter.toLowerCase())) continue;
            if (authorFilter && !author.username.toLowerCase().includes(authorFilter.toLowerCase())) continue;
            if (startDate && new Date(sub.submission_time) < startDate) continue;
            if (endDate && new Date(sub.submission_time) > new Date(endDate).setHours(23,59,59,999)) continue;

            const otherAccepted = await db.findOne(db.submissions, {
                novel_id: sub.novel_id,
                status: 'accepted',
                publisher_id: { $ne: publisherId }
            });
            const isAcceptedByOther = !!otherAccepted;
            let displayStatus, canInteract = true, canDownload = true;
            if (sub.status === 'accepted') { displayStatus = '已接受'; canInteract = false; }
            else if (sub.status === 'withdrawn') { displayStatus = '已撤稿'; canInteract = false; canDownload = false; }
            else if (isAcceptedByOther) { displayStatus = '已被其他收稿方接收'; canInteract = false; canDownload = false; }
            else if (sub.status === 'rejected') { displayStatus = '已拒绝'; canInteract = false; canDownload = false; }
            else { displayStatus = '待定'; canInteract = true; canDownload = true; }

            processed.push({
                id: sub._id, status: sub.status, submission_time: sub.submission_time,
                novel_id: novel._id, novel_title: novel.title, novel_description: novel.description,
                novel_genre: novel.genre || '',
                file_path: novel.file_path, author_name: author.username, author_email: author.email,
                author_bio: author.bio || '',
                downloaded: sub.downloaded || false,
                displayStatus, canInteract, canDownload, is_accepted_by_other: isAcceptedByOther
            });
        }

        let filtered = processed;
        if (statusFilter === 'other_accepted') {
            filtered = filtered.filter(item => item.is_accepted_by_other === true);
        } else if (statusFilter === 'pending') {
            filtered = filtered.filter(item => item.status === 'pending' && !item.is_accepted_by_other);
        } else if (statusFilter) {
            filtered = filtered.filter(item => item.status === statusFilter);
        }

        filtered.sort((a, b) => {
            let valA, valB;
            if (sortBy === 'submission_time') { valA = new Date(a.submission_time); valB = new Date(b.submission_time); }
            else if (sortBy === 'novel_title') { valA = a.novel_title.toLowerCase(); valB = b.novel_title.toLowerCase(); }
            else if (sortBy === 'author_name') { valA = a.author_name.toLowerCase(); valB = b.author_name.toLowerCase(); }
            else if (sortBy === 'status') {
                const orderMap = { 'pending': 1, 'accepted': 2, 'rejected': 3, 'withdrawn': 4, 'other_accepted': 5 };
                const getKey = (item) => item.is_accepted_by_other ? 'other_accepted' : item.status;
                valA = orderMap[getKey(a)] || 99;
                valB = orderMap[getKey(b)] || 99;
            } else {
                valA = a[sortBy];
                valB = b[sortBy];
            }
            if (valA < valB) return sortOrder === 1 ? -1 : 1;
            if (valA > valB) return sortOrder === 1 ? 1 : -1;
            return 0;
        });

        const total = filtered.length;
        const paginated = filtered.slice(skip, skip + pageSize);

        res.json({
            submissions: paginated,
            pagination: {
                currentPage: page,
                pageSize: pageSize,
                total: total,
                totalPages: Math.ceil(total / pageSize)
            }
        });
    } catch (err) {
        console.error('收件箱API错误:', err);
        res.status(500).json({ error: '服务器错误: ' + err.message });
    }
};

// 接受稿件
const acceptSubmission = async (req, res) => {
    const submissionId = req.params.submissionId;
    const publisherId = req.session.userId;
    try {
        const submission = await db.findOne(db.submissions, { _id: submissionId });
        if (!submission) return res.status(404).send('投稿记录不存在');
        if (submission.publisher_id !== publisherId) return res.status(403).send('无权限操作');
        if (submission.status !== 'pending') return res.send('该稿件状态已变更，无法接受');
        const otherAccepted = await db.findOne(db.submissions, {
            novel_id: submission.novel_id,
            status: 'accepted',
            publisher_id: { $ne: publisherId }
        });
        if (otherAccepted) return res.send('该作品已被其他收稿方接受，无法再接受');
        await db.update(db.submissions, { _id: submissionId }, { $set: { status: 'accepted', updated_time: new Date() } });
        const novel = await db.findOne(db.novels, { _id: submission.novel_id });
        const author = await db.findOne(db.users, { _id: novel.author_id });
        const acceptingPublisher = await db.findOne(db.users, { _id: publisherId });
        if (author && author.email) {
            await sendEmail(author.email, `稿件《${novel.title}》已被接受`, `<p>您好 ${author.username}，您的作品《${novel.title}》已被 ${acceptingPublisher.username} 接受。</p><p>感谢您的投稿！</p>`);
        }
        const otherSubmissions = await db.find(db.submissions, {
            novel_id: submission.novel_id,
            publisher_id: { $ne: publisherId }
        });
        for (let otherSub of otherSubmissions) {
            const otherPublisher = await db.findOne(db.users, { _id: otherSub.publisher_id });
            if (otherPublisher && otherPublisher.email && otherSub.status === 'pending') {
                await sendEmail(
                    otherPublisher.email,
                    `稿件《${novel.title}》已被其他收稿方接受`,
                    `<p>您好 ${otherPublisher.username}，</p>
                     <p>您曾收到过投稿《${novel.title}》，但该稿件已被另一家收稿方接受，因此您无需再处理。</p>
                     <p>感谢您的理解与支持！</p>`
                );
            }
        }
        res.redirect('/publisher/dashboard');
    } catch (err) {
        console.error(err);
        res.status(500).send('操作失败');
    }
};

// 拒绝稿件
const rejectSubmission = async (req, res) => {
    const submissionId = req.params.submissionId;
    const publisherId = req.session.userId;
    try {
        const submission = await db.findOne(db.submissions, { _id: submissionId });
        if (!submission) return res.status(404).send('投稿记录不存在');
        if (submission.publisher_id !== publisherId) return res.status(403).send('无权限操作');
        if (submission.status !== 'pending') return res.send('该稿件状态已变更，无法拒绝');
        const otherAccepted = await db.findOne(db.submissions, {
            novel_id: submission.novel_id,
            status: 'accepted',
            publisher_id: { $ne: publisherId }
        });
        if (otherAccepted) return res.send('该作品已被其他收稿方接受，无法拒绝');
        await db.update(db.submissions, { _id: submissionId }, { $set: { status: 'rejected', updated_time: new Date() } });
        const novel = await db.findOne(db.novels, { _id: submission.novel_id });
        const author = await db.findOne(db.users, { _id: novel.author_id });
        const publisher = await db.findOne(db.users, { _id: publisherId });
        if (author && author.email) {
            await sendEmail(author.email, `稿件《${novel.title}》未被接受`, `<p>您好 ${author.username}，您的作品《${novel.title}》已被 ${publisher.username} 拒绝。</p><p>希望您继续努力！</p>`);
        }
        res.redirect('/publisher/dashboard');
    } catch (err) { res.status(500).send('操作失败'); }
};

// 下载稿件（简化文件名处理，使用 decodeOriginalName 直接得到正确名称）
const downloadSubmission = async (req, res) => {
    const submissionId = req.params.submissionId;
    const publisherId = req.session.userId;

    try {
        const submission = await db.findOne(db.submissions, { _id: submissionId });
        if (!submission) return res.status(404).send('稿件不存在');
        if (submission.publisher_id !== publisherId) return res.status(403).send('无权限下载');
        const novel = await db.findOne(db.novels, { _id: submission.novel_id });
        if (!novel) return res.status(404).send('作品信息丢失');

        const otherAccepted = await db.findOne(db.submissions, {
            novel_id: submission.novel_id,
            status: 'accepted',
            publisher_id: { $ne: publisherId }
        });
        if (submission.status === 'rejected') return res.status(403).send('该稿件已被拒绝，无法下载');
        if (submission.status === 'withdrawn') return res.status(403).send('该稿件已被作者撤稿，无法下载');
        if (otherAccepted && submission.status !== 'accepted') return res.status(403).send('该作品已被其他收稿方接受，无法下载');
        if (!fs.existsSync(novel.file_path)) return res.status(404).send('文件不存在');

        // ---------- 文件名处理 ----------
        let downloadName = '';
        if (novel.original_name_base64) {
            downloadName = decodeOriginalName(novel.original_name_base64);
        }
        // 兼容没有 original_name_base64 的旧数据
        if (!downloadName && novel.original_name) {
            downloadName = novel.original_name;
        }
        // 最终保底名
        if (!downloadName) {
            downloadName = `submission_${Date.now()}`;
        }

        // 清理文件名中非法字符
        downloadName = downloadName.replace(/[\\/:*?"<>|]/g, '_');
        const ext = path.extname(novel.file_path);
        if (ext && !downloadName.toLowerCase().endsWith(ext.toLowerCase())) {
            downloadName += ext;
        }

        // 设置符合 RFC 5987 标准的响应头
        const encodedName = encodeURIComponent(downloadName);
        res.setHeader('Content-Disposition', 
            `attachment; filename="${encodedName}"; filename*=UTF-8''${encodedName}`);
        res.sendFile(novel.file_path);

        // ---------- 首次下载标记及自动拒稿逻辑 ----------
        if (!submission.downloaded) {
            const nowTime = new Date();
            await db.update(db.submissions, { _id: submissionId }, { 
                $set: { downloaded: true, downloaded_at: nowTime } 
            });
            
            let delayMs = 5000;
            if (novel.genre === '诗歌') delayMs = 3000;
            else if (novel.genre === '短篇') delayMs = 5000;
            else if (novel.genre === '中篇') delayMs = 60000;
            else if (novel.genre === '长篇') delayMs = 300000;
            
            console.log(`稿件 ${submissionId} (${novel.genre}) 已下载，${delayMs/1000}秒后将自动拒稿...`);
            
            setTimeout(async () => {
                const currentSub = await db.findOne(db.submissions, { _id: submissionId });
                if (currentSub && currentSub.status === 'pending') {
                    await db.update(db.submissions, { _id: submissionId }, { $set: { status: 'rejected', updated_time: new Date() } });
                    const author = await db.findOne(db.users, { _id: novel.author_id });
                    if (author && author.email) {
                        await sendEmail(author.email, `稿件《${novel.title}》未被接受`, `<p>您好 ${author.username}，您的作品《${novel.title}》已被系统自动拒稿。</p><p>希望您继续努力！</p>`);
                    }
                    console.log(`自动拒稿完成：${submissionId}`);
                }
            }, delayMs);
        }
    } catch (err) {
        console.error(err);
        res.status(500).send('下载失败');
    }
};

// 自动拒稿定时任务
const autoRejectOverdueSubmissions = async () => {
    console.log('[定时任务] 开始检查自动拒稿...');
    try {
        const now = new Date();
        const overdueSubmissions = await db.find(db.submissions, { 
            status: 'pending',
            auto_reject_deadline: { $lt: now }
        });
        let rejectedCount = 0;
        for (const sub of overdueSubmissions) {
            await db.update(db.submissions, { _id: sub._id }, { 
                $set: { status: 'rejected', updated_time: now } 
            });
            console.log(`自动拒稿：投稿ID ${sub._id}`);
            const novel = await db.findOne(db.novels, { _id: sub.novel_id });
            if (novel) {
                const author = await db.findOne(db.users, { _id: novel.author_id });
                if (author && author.email) {
                    const subject = `稿件《${novel.title}》未被接受`;
                    const html = `<p>您好 ${author.username}，</p>
                                  <p>您的作品《${novel.title}》因超过处理期限未被收稿方处理，已被系统自动拒稿。</p>
                                  <p>希望您继续努力！</p>`;
                    await sendEmail(author.email, subject, html).catch(err => console.error(`自动拒稿邮件发送失败: ${err}`));
                }
            }
            rejectedCount++;
        }
        console.log(`[定时任务] 自动拒稿完成，共拒稿 ${rejectedCount} 篇。`);
    } catch (err) {
        console.error('[定时任务] 自动拒稿出错:', err);
    }
};

module.exports = {
    getDashboard,
    getInbox,
    acceptSubmission,
    rejectSubmission,
    downloadSubmission,
    autoRejectOverdueSubmissions
};