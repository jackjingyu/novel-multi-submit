// 设置全局模板变量
function setLocals(req, res, next) {
    if (req.session.userId) {
        res.locals.user = {
            username: req.session.username,
            role: req.session.role,
            category: req.session.category
        };
    } else {
        res.locals.user = null;
    }
    res.locals.currentPath = req.path;
    next();
}

module.exports = setLocals;  // 直接导出函数