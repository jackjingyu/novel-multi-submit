const nodemailer = require('nodemailer');
const { emailConfig } = require('../config/constants');

const transporter = nodemailer.createTransport(emailConfig);

async function sendEmail(to, subject, htmlContent, attachments = []) {
    try {
        await transporter.sendMail({
            from: `"多投网" <${emailConfig.auth.user}>`,
            to: to,
            subject: subject,
            html: htmlContent,
            attachments: attachments
        });
        console.log(`邮件已发送至 ${to}`);
    } catch (err) {
        console.error('邮件发送失败:', err);
    }
}

module.exports = { sendEmail };