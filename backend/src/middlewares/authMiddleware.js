const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const db = require('../config/database');
const { normalizeUserId } = require('../utils/userIdHelper');
require('dotenv').config();

// ค่าที่เคยเขียนไว้ในโค้ดหรือคู่มือ ใครเห็นก็ปลอม Token แอดมินได้ จึงไม่ยอมรับ
const PUBLIC_SECRETS = [
  'orange_music_super_secret_jwt_key_2026',
  'orange_music_prod_secret_2026_xyz'
];

function loadJwtSecret() {
  const secret = (process.env.JWT_SECRET || '').trim();
  if (secret && !PUBLIC_SECRETS.includes(secret)) return secret;
  console.warn('⚠️ ยังไม่ได้ตั้ง JWT_SECRET ที่ปลอดภัย: ใช้ค่าสุ่มชั่วคราว ผู้ใช้ต้องเข้าสู่ระบบใหม่ทุกครั้งที่เซิร์ฟเวอร์รีสตาร์ท');
  return crypto.randomBytes(48).toString('hex');
}

const JWT_SECRET = loadJwtSecret();

// Middleware ตรวจสอบ JWT Token
async function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบก่อนทำรายการ' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const lookupId = normalizeUserId(decoded.id);
    const user = await db.get(`SELECT user_id, user_id AS id, username, email, full_name, role, avatar, created_at FROM users WHERE user_id = ?`, [lookupId]);

    // user_id ของบัญชีที่ถูกลบอาจถูกใช้ซ้ำ จึงต้องเทียบชื่อผู้ใช้ใน Token ด้วย
    if (!user || user.username !== decoded.username) {
      return res.status(401).json({ success: false, message: 'ไม่พบบัญชีผู้ใช้งานในระบบ' });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(403).json({ success: false, message: 'เซสชันหมดอายุหรือไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่อีกครั้ง' });
  }
}

// Middleware สำหรับ Endpoint ที่สามารถเข้าถึงได้ทั้งผู้ใช้ทั่วไปและแขก (Guest)
async function optionalToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    req.user = null;
    return next();
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const lookupId = normalizeUserId(decoded.id);
    const user = await db.get(`SELECT user_id, user_id AS id, username, email, full_name, role, avatar FROM users WHERE user_id = ?`, [lookupId]);
    req.user = user && user.username === decoded.username ? user : null;
  } catch (err) {
    req.user = null;
  }
  next();
}

// Middleware ตรวจสอบสิทธิ์ตามบทบาท (Role-based Access Control)
function requireRole(allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบก่อนทำรายการ' });
    }

    const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ 
        success: false, 
        message: 'คุณไม่มีสิทธิ์เข้าถึงส่วนนี้ (สำหรับ ' + roles.join(' หรือ ') + ' เท่านั้น)' 
      });
    }
    next();
  };
}

module.exports = {
  authenticateToken,
  optionalToken,
  requireRole,
  JWT_SECRET
};
