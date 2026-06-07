const fs = require('fs');
const iconv = require('iconv-lite');
const db = require('../database');

// 将原始文件名转为 Base64（使用 UTF-8 编码，完整保留 Unicode）
function encodeOriginalName(filename) {
    if (!filename) return '';
    const buffer = Buffer.from(filename, 'utf8');
    return buffer.toString('base64');
}

// 从 Base64 还原原始文件名：优先 UTF-8，失败则尝试 GBK（兼容旧数据）
function decodeOriginalName(base64Str) {
    if (!base64Str) return '';

    const buffer = Buffer.from(base64Str, 'base64');

    // 1. 优先 UTF-8（新数据）
    let utf8Decoded = buffer.toString('utf8');
    // 如果没有出现 � 且非空，说明是有效的 UTF-8 文本
    if (!utf8Decoded.includes('�') && utf8Decoded.length > 0) {
        return utf8Decoded;
    }

    // 2. 尝试 GBK（兼容旧数据，例如之前使用 binary 编码存储的）
    try {
        let gbkDecoded = iconv.decode(buffer, 'gbk');
        if (!gbkDecoded.includes('�') && gbkDecoded.length > 0) {
            return gbkDecoded;
        }
    } catch (e) {
        // 忽略解码错误
    }

    // 3. 保底：返回带时间戳的文件名
    return `download_${Date.now()}`;
}

// 保留原有的 fixFilename（向后兼容，新流程不再使用）
function fixFilename(filename) {
    if (!filename) return '';
    try {
        const buffer = Buffer.from(filename, 'binary');
        let decoded = iconv.decode(buffer, 'gbk');
        if (/[^\x00-\x7F\u4e00-\u9fa5]/.test(decoded)) {
            decoded = iconv.decode(buffer, 'utf8');
        }
        return decoded;
    } catch (e) {
        return filename;
    }
}

// 定时清理超过一年的上传文件
async function deleteOldFiles() {
    console.log('[定时任务] 开始清理超过一年的上传文件...');
    try {
        const oneYearAgo = new Date();
        oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
        const oldNovels = await db.find(db.novels, { upload_time: { $lt: oneYearAgo } });
        let deletedCount = 0;
        for (const novel of oldNovels) {
            if (novel.file_path && fs.existsSync(novel.file_path)) {
                try {
                    fs.unlinkSync(novel.file_path);
                    console.log(`已删除文件: ${novel.file_path}`);
                    deletedCount++;
                } catch (err) {
                    console.error(`删除文件失败 ${novel.file_path}:`, err);
                }
                await db.update(db.novels, { _id: novel._id }, { $set: { file_path: null } });
            }
        }
        console.log(`[定时任务] 清理完成，共删除 ${deletedCount} 个文件。`);
    } catch (err) {
        console.error('[定时任务] 清理文件时出错:', err);
    }
}

// 自动拒稿超时稿件
async function autoRejectOverdueSubmissions() {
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
            rejectedCount++;
        }
        console.log(`[定时任务] 自动拒稿完成，共拒稿 ${rejectedCount} 篇。`);
    } catch (err) {
        console.error('[定时任务] 自动拒稿出错:', err);
    }
}

module.exports = {
    fixFilename,
    encodeOriginalName,
    decodeOriginalName,
    deleteOldFiles,
    autoRejectOverdueSubmissions
};