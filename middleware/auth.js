function requireLogin(req, res, next) {
    if (!req.session.userId) return res.redirect('/login');
    next();
}

function requireRole(role) {
    return (req, res, next) => {
        if (req.session.role !== role) return res.status(403).send('无权限访问');
        next();
    };
}

function requireAdmin(req, res, next) {
    if (!req.session.userId) return res.redirect('/login');
    if (req.session.username !== 'admin') return res.status(403).send('无权限访问');
    next();
}

module.exports = { requireLogin, requireRole, requireAdmin };