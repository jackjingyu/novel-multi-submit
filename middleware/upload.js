const path = require('path');
const multer = require('multer');
const fs = require('fs');
const iconv = require('iconv-lite');

const uploadDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

// 从原始二进制缓冲区正确解码文件名（UTF-8 优先，GBK 回退）
function decodeFileName(originalname) {
    if (!originalname) return '';
    // 将原名字符串视为 binary 数据，转为 Buffer
    const buffer = Buffer.from(originalname, 'binary');
    // 尝试 UTF-8
    let decoded = iconv.decode(buffer, 'utf8');
    if (!decoded.includes('�')) return decoded;
    // 尝试 GBK
    decoded = iconv.decode(buffer, 'gbk');
    if (!decoded.includes('�')) return decoded;
    // 保底
    return originalname;
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ext = path.extname(file.originalname);
        cb(null, uniqueSuffix + ext);
    }
});

// 关键：使用 fileFilter 在文件对象进入控制器前修复 originalname
const upload = multer({ 
    storage,
    fileFilter: (req, file, cb) => {
        file.originalname = decodeFileName(file.originalname);
        cb(null, true);
    }
});

module.exports = { upload };