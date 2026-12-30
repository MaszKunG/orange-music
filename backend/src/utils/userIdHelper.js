// บัญชีผู้ดูแลระบบสูงสุด ไม่สนตัวพิมพ์เล็ก/ใหญ่ เพราะบัญชีจริงอาจเป็น 'masz' หรือ 'Masz'
// ปลอดภัยเพราะ isReservedUsername กันไม่ให้ใครสมัครหรือสร้างชื่อนี้ซ้ำ
function isSuperAdminName(username) {
  return String(username || '').toLowerCase() === 'masz';
}

function isSuperAdmin(user) {
  return Boolean(user) && user.role === 'admin' && isSuperAdminName(user.username);
}

// ชื่อที่ไม่อนุญาตให้สมัครหรือสร้างใหม่ (ไม่สนตัวพิมพ์เล็ก/ใหญ่)
function isReservedUsername(username) {
  return ['masz', 'admin'].includes(String(username).trim().toLowerCase());
}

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

/**
 * แปลงเลข ID (เช่น 1, 8, 12) เป็นรหัสหมวดหมู่รูปแบบ C001, C008, C012
 */
function formatCategoryId(num) {
  const n = Number(num);
  if (!Number.isFinite(n) || n < 1) return 'C001';
  return `C${String(n).padStart(3, '0')}`;
}

/**
 * แปลงรหัสหมวดหมู่ที่อาจเป็นตัวเลข (เช่น 1) หรือรูปแบบใหม่ ('C001') ให้เป็น 'C001'
 */
function normalizeCategoryId(val) {
  if (val === null || val === undefined || val === '') return val;
  const str = String(val).trim();
  if (/^\d+$/.test(str)) {
    return formatCategoryId(parseInt(str, 10));
  }
  return str;
}

/**
 * สร้างรหัส category_id ถัดไปอัตโนมัติ (เช่น C001 -> C002 -> ... -> C009)
 */
async function generateNextCategoryId(db) {
  const rows = await db.all(`SELECT category_id FROM categories WHERE category_id LIKE 'C%'`);
  let maxNum = 0;
  for (const row of rows) {
    const match = String(row.category_id || '').match(/^C(\d+)$/i);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return formatCategoryId(maxNum + 1);
}

/**
 * แปลงเลข ID (เช่น 1, 8, 12) เป็นรหัสเพลงรูปแบบ S001, S008, S012
 */
function formatSongId(num) {
  const n = Number(num);
  if (!Number.isFinite(n) || n < 1) return 'S001';
  return `S${String(n).padStart(3, '0')}`;
}

/**
 * แปลงรหัสเพลงที่อาจเป็นตัวเลข (เช่น 1) หรือรูปแบบใหม่ ('S001') ให้เป็น 'S001'
 */
function normalizeSongId(val) {
  if (val === null || val === undefined || val === '') return val;
  const str = String(val).trim();
  if (/^\d+$/.test(str)) {
    return formatSongId(parseInt(str, 10));
  }
  return str;
}

/**
 * สร้างรหัส song_id ถัดไปอัตโนมัติ (เช่น S001 -> S002 -> ... -> S015)
 */
async function generateNextSongId(db) {
  const rows = await db.all(`SELECT song_id FROM songs WHERE song_id LIKE 'S%'`);
  let maxNum = 0;
  for (const row of rows) {
    const match = String(row.song_id || '').match(/^S(\d+)$/i);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return formatSongId(maxNum + 1);
}

/**
 * แปลงเลข ID (เช่น 1, 5, 12) เป็นรหัสเพลย์ลิสต์รูปแบบ PL001, PL005, PL012
 */
function formatPlaylistId(num) {
  const n = Number(num);
  if (!Number.isFinite(n) || n < 1) return 'PL001';
  return `PL${String(n).padStart(3, '0')}`;
}

/**
 * แปลงรหัสเพลย์ลิสต์ที่อาจเป็นตัวเลข (เช่น 1) หรือรูปแบบใหม่ ('PL001') ให้เป็น 'PL001'
 */
function normalizePlaylistId(val) {
  if (val === null || val === undefined || val === '') return val;
  const str = String(val).trim();
  if (/^\d+$/.test(str)) {
    return formatPlaylistId(parseInt(str, 10));
  }
  return str;
}

/**
 * สร้างรหัส playlist_id ถัดไปอัตโนมัติ (เช่น PL001 -> PL002 -> ... -> PL006)
 */
async function generateNextPlaylistId(db) {
  const rows = await db.all(`SELECT playlist_id FROM playlists WHERE playlist_id LIKE 'PL%'`);
  let maxNum = 0;
  for (const row of rows) {
    const match = String(row.playlist_id || '').match(/^PL(\d+)$/i);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return formatPlaylistId(maxNum + 1);
}

/**
 * แปลงเลข ID (เช่น 1, 14) เป็นรหัส passwordreset_id รูปแบบ PS001, PS014
 */
function formatPasswordResetId(num) {
  const n = Number(num);
  if (!Number.isFinite(n) || n < 1) return 'PS001';
  return `PS${String(n).padStart(3, '0')}`;
}

/**
 * สร้างรหัส passwordreset_id ถัดไปอัตโนมัติ (เช่น PS001 -> PS002 -> ... -> PS019)
 */
async function generateNextPasswordResetId(db) {
  const rows = await db.all(`SELECT passwordreset_id FROM password_resets WHERE passwordreset_id LIKE 'PS%'`);
  let maxNum = 0;
  for (const row of rows) {
    const match = String(row.passwordreset_id || '').match(/^PS(\d+)$/i);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return formatPasswordResetId(maxNum + 1);
}

/**
 * แปลงเลข ID (เช่น 1, 14) เป็นรหัส notification_id รูปแบบ NT001, NT014
 */
function formatNotificationId(num) {
  const n = Number(num);
  if (!Number.isFinite(n) || n < 1) return 'NT001';
  return `NT${String(n).padStart(3, '0')}`;
}

/**
 * แปลงรหัสการแจ้งเตือนที่อาจเป็นตัวเลข (เช่น 1) หรือรูปแบบใหม่ ('NT001') ให้เป็น 'NT001'
 */
function normalizeNotificationId(val) {
  if (val === null || val === undefined || val === '') return val;
  const str = String(val).trim();
  if (/^\d+$/.test(str)) {
    return formatNotificationId(parseInt(str, 10));
  }
  return str;
}

/**
 * สร้างรหัส notification_id ถัดไปอัตโนมัติ (เช่น NT001 -> NT002 -> ...)
 */
async function generateNextNotificationId(db) {
  const rows = await db.all(`SELECT notification_id FROM notifications WHERE notification_id LIKE 'NT%'`);
  let maxNum = 0;
  for (const row of rows) {
    const match = String(row.notification_id || '').match(/^NT(\d+)$/i);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return formatNotificationId(maxNum + 1);
}

module.exports = {
  isSuperAdminName,
  isSuperAdmin,
  isReservedUsername,
  formatUserId,
  normalizeUserId,
  generateNextUserId,
  formatCategoryId,
  normalizeCategoryId,
  generateNextCategoryId,
  formatSongId,
  normalizeSongId,
  generateNextSongId,
  formatPlaylistId,
  normalizePlaylistId,
  generateNextPlaylistId,
  formatPasswordResetId,
  generateNextPasswordResetId,
  formatNotificationId,
  normalizeNotificationId,
  generateNextNotificationId,
};
