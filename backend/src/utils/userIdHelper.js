/**
 * แปลงเลข ID (เช่น 1, 14) เป็นรหัสผู้ใช้รูปแบบ USER01, USER14
 */
function formatUserId(num) {
  const n = Number(num);
  if (!Number.isFinite(n) || n < 1) return 'USER01';
  return `USER${n < 10 ? '0' + n : String(n)}`;
}

/**
 * แปลง ID ที่อาจมาจาก Token เดิม (ตัวเลข เช่น 8) หรือรูปแบบใหม่ ('USER08') ให้เป็น 'USER08'
 */
function normalizeUserId(val) {
  if (val === null || val === undefined) return val;
  const str = String(val).trim();
  if (/^\d+$/.test(str)) {
    return formatUserId(parseInt(str, 10));
  }
  return str;
}

/**
 * สร้างรหัส user_id ถัดไปอัตโนมัติ (เช่น USER01 -> USER02 -> ... -> USER15)
 */
async function generateNextUserId(db) {
  const rows = await db.all(`SELECT user_id FROM users WHERE user_id LIKE 'USER%'`);
  let maxNum = 0;
  for (const row of rows) {
    const match = String(row.user_id || '').match(/^USER(\d+)$/i);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return formatUserId(maxNum + 1);
}

module.exports = {
  formatUserId,
  normalizeUserId,
  generateNextUserId,
};
