function isStrongPassword(password) {
    const hasUpperCase = /[A-Z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    const hasSpecial = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(password);
    const isLongEnough = password.length >= 8;
    return hasUpperCase && hasNumber && hasSpecial && isLongEnough;
}

function generateRandomPassword() {
    return Math.random().toString(36).slice(-8);
}

module.exports = { isStrongPassword, generateRandomPassword };