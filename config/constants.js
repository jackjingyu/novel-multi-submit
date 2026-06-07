// 端口和密钥配置
const PORT = 3000;
const SESSION_SECRET = 'novel_submission_secret_key';

// 邮件配置（建议后续改为环境变量）
const emailConfig = {
    host: 'smtp.163.com',
    port: 465,
    secure: true,
    auth: {
        user: 'duotouwang@163.com',
        pass: 'VJ42b37AUJFzgyvd'
    }
};

module.exports = {
    PORT,
    SESSION_SECRET,
    emailConfig
};