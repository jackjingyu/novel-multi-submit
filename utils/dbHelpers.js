const db = require('../database');

async function getFilteredUsers(queryParams) {
    const { username, email, role, status } = queryParams;
    let query = {};
    if (username) query.username = new RegExp(username, 'i');
    if (email) query.email = new RegExp(email, 'i');
    if (role) query.role = role;
    if (status) query.status = status;
    return await db.find(db.users, query);
}

module.exports = { getFilteredUsers };