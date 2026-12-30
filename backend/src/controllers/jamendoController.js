const db = require('../config/database');

const PREFIX = 'jamendo:';
const isJamendoId = (id) => typeof id === 'string' && id.startsWith(PREFIX);
const toTrackId = (id) => String(id).replace(PREFIX, '');

// คอลัมน์ในรูปแบบเดียวกับเพลงในเว็บ เพื่อให้การ์ดและเครื่องเล่นใช้ร่วมกันได้
const SONG_COLUMNS = `
  '${PREFIX}' || t.track_id AS id, t.title, t.artist, t.album, t.play_count,
  t.audio_url AS audio_path, t.cover_url AS cover_path, t.share_url AS jamendo_url, t.license_url,
  'jamendo' AS source_type
`;

// ค้นหาในคลัง Jamendo ที่เก็บไว้ (ไม่ยิงไปที่ Jamendo ทุกครั้งที่ค้น)
async function getTracks(req, res) {
  try {
    const { search, sort } = req.query;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);

    let where = 'WHERE 1=1';
    const params = [];
    if (search && String(search).trim()) {
      const term = `%${String(search).trim()}%`;
      where += ` AND (t.title LIKE ? OR t.artist LIKE ? OR t.album LIKE ? OR t.tags LIKE ?)`;
      params.push(term, term, term, term);
    }
    // sort=played: เฉพาะเพลงที่มีคนฟังในเว็บเราแล้ว
    if (sort === 'played') where += ` AND t.play_count > 0`;
    const orders = {
      played: 't.play_count DESC, t.position',
      popular: 't.play_count DESC, t.position',
      title: 't.title, t.position',
    };
    const order = orders[sort] || 't.position';

    const [songs, count] = await Promise.all([
      db.all(
        `SELECT ${SONG_COLUMNS} FROM jamendo_tracks t ${where} ORDER BY ${order} LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      ),
      db.get(`SELECT COUNT(*) AS total FROM jamendo_tracks t ${where}`, params),
    ]);
    const total = Number(count?.total || 0);
    return res.json({ success: true, songs, total, has_more: offset + songs.length < total });
  } catch (err) {
    console.error('Get jamendo tracks error:', err);
    return res.status(500).json({ success: false, message: 'เกิดข้อผิดพลาดในการโหลดเพลงจาก Jamendo' });
  }
}

async function countPlay(req, res) {
  try {
    const result = await db.run(
      `UPDATE jamendo_tracks SET play_count = play_count + 1 WHERE track_id = ?`,
      [toTrackId(req.params.id)]
    );
    if (!result.changes) return res.status(404).json({ success: false, message: 'ไม่พบเพลงนี้' });
    return res.json({ success: true });
  } catch (err) {
    console.error('Count jamendo play error:', err);
    return res.status(500).json({ success: false, message: 'เกิดข้อผิดพลาดในการนับยอดฟัง' });
  }
}

module.exports = { getTracks, countPlay, isJamendoId, toTrackId, SONG_COLUMNS };
