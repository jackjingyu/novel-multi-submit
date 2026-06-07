const db = require('../database');

// 清理过期活动（内部函数）
async function cleanExpiredActivities() {
    const now = new Date();
    const activities = await db.find(db.activities, {});
    const expired = activities.filter(a => new Date(a.deadline) < now);
    for (let activity of expired) {
        await db.remove(db.activities, { _id: activity._id }, {});
        console.log(`[自动清理] 已删除过期活动：${activity.title}`);
    }
}

// 征文活动列表页
const getActivities = async (req, res) => {
    await cleanExpiredActivities();
    const category = req.query.category || 'recommend';
    let activities = await db.find(db.activities, {});
    if (category !== 'recommend') activities = activities.filter(a => a.category === category);
    activities.sort((a, b) => {
        if (a.isPinned !== b.isPinned) return b.isPinned - a.isPinned;
        return new Date(a.deadline) - new Date(b.deadline);
    });
    res.render('activities', { activities, currentCategory: category });
};

// 活动详情页
const getActivityDetail = async (req, res) => {
    await cleanExpiredActivities();
    const activity = await db.findOne(db.activities, { _id: req.params.id });
    if (!activity) return res.status(404).send('活动不存在');
    res.render('activity_detail', { activity });
};

module.exports = {
    getActivities,
    getActivityDetail
};