const fs = require('fs');
const path = require('path');
const Datastore = require('nedb');

const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir);
}

const usersDB = new Datastore({ filename: path.join(dataDir, 'users.db'), autoload: true });
const novelsDB = new Datastore({ filename: path.join(dataDir, 'novels.db'), autoload: true });
const submissionsDB = new Datastore({ filename: path.join(dataDir, 'submissions.db'), autoload: true });
const verificationCodesDB = new Datastore({ filename: path.join(dataDir, 'verification_codes.db'), autoload: true });

const db = {
  insert: (collection, doc) => new Promise((resolve, reject) => {
    collection.insert(doc, (err, newDoc) => err ? reject(err) : resolve(newDoc));
  }),
  findOne: (collection, query) => new Promise((resolve, reject) => {
    collection.findOne(query, (err, doc) => err ? reject(err) : resolve(doc));
  }),
  find: (collection, query) => new Promise((resolve, reject) => {
    collection.find(query).exec((err, docs) => err ? reject(err) : resolve(docs));
  }),
  update: (collection, query, update, options = {}) => new Promise((resolve, reject) => {
    collection.update(query, update, options, (err, num) => err ? reject(err) : resolve(num));
  }),
  remove: (collection, query, options = {}) => new Promise((resolve, reject) => {
    collection.remove(query, options, (err, num) => err ? reject(err) : resolve(num));
  }),
  run: () => Promise.resolve(),
  users: usersDB,
  novels: novelsDB,
  submissions: submissionsDB,
  verificationCodes: verificationCodesDB
};

usersDB.ensureIndex({ fieldName: 'username', unique: true });
usersDB.ensureIndex({ fieldName: 'isAdmin' });
submissionsDB.ensureIndex({ fieldName: 'novel_id' });
submissionsDB.ensureIndex({ fieldName: 'publisher_id' });
submissionsDB.ensureIndex({ fieldName: 'downloaded' });
novelsDB.ensureIndex({ fieldName: 'author_id' });
verificationCodesDB.ensureIndex({ fieldName: 'email' });
verificationCodesDB.ensureIndex({ fieldName: 'expires_at' });

console.log('NeDB 数据库初始化完成（数据保存在 data/ 文件夹）');
module.exports = db;