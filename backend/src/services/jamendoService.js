const db = require('../config/database');

// คลังเพลง Jamendo: เก็บเฉพาะข้อมูลเพลงและลิงก์ ไม่เก็บไฟล์เสียง (เสียงสตรีมจาก Jamendo โดยตรง)
const API_BASE = process.env.JAMENDO_API_BASE || 'https://api.jamendo.com/v3.0';
const PAGE_SIZE = 200; // สูงสุดที่ Jamendo ให้ต่อคำขอ
const TOTAL_SONGS = 5000;
const SYNC_EVERY_MS = 24 * 60 * 60 * 1000;

let syncing = null;

async function initJamendoTables() {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS jamendo_tracks (
      track_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      album TEXT,
      tags TEXT,
      language TEXT CHECK(language IN ('thai', 'international')) NOT NULL,
      audio_url TEXT NOT NULL,
      cover_url TEXT,
      share_url TEXT NOT NULL,
      license_url TEXT,
      position INTEGER NOT NULL,
      play_count INTEGER NOT NULL DEFAULT 0,
      synced_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS playlist_jamendo_tracks (
      playlist_id TEXT NOT NULL,
      track_id TEXT NOT NULL,
      added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (playlist_id, track_id),
      FOREIGN KEY (playlist_id) REFERENCES playlists(playlist_id) ON DELETE CASCADE,
      FOREIGN KEY (track_id) REFERENCES jamendo_tracks(track_id) ON DELETE CASCADE
    );
  `);
}

async function fetchTracks(params) {
  const query = new URLSearchParams({
    client_id: process.env.JAMENDO_CLIENT_ID,
    format: 'json',
    limit: String(PAGE_SIZE),
    include: 'musicinfo',
    imagesize: '300',
    audioformat: 'mp32',
    ...params,
  });
  const res = await fetch(`${API_BASE}/tracks/?${query}`, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`Jamendo ตอบกลับ HTTP ${res.status}`);
  const data = await res.json();
  if (data.headers?.status !== 'success') {
    throw new Error(`Jamendo: ${data.headers?.error_message || 'ไม่ทราบสาเหตุ'}`);
  }
  return data.results || [];
}

// เติมเพลงลงใน found จนครบ target หรือจน Jamendo ไม่มีเพลงให้อีก
async function collect(found, target, language, params) {
  for (let offset = 0; found.size < target; offset += PAGE_SIZE) {
    const page = await fetchTracks({ order: 'popularity_total', offset: String(offset), ...params });
    if (page.length === 0) break;
    for (const track of page) {
      if (found.size >= target) break;
      // เพลงไทยส่วนที่เกินครึ่งต้องไม่ถูกนับเป็นเพลงสากล
      if (language === 'international' && track.musicinfo?.lang === 'th') continue;
      if (track.audio && track.shareurl && !found.has(String(track.id))) {
        found.set(String(track.id), { track, language });
      }
    }
  }
}

function upsertStatement({ track, language }, position, syncedAt) {
  const tags = Object.values(track.musicinfo?.tags || {}).flat().join(' ');
  return {
    sql: `
      INSERT INTO jamendo_tracks
        (track_id, title, artist, album, tags, language, audio_url, cover_url, share_url, license_url, position, synced_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(track_id) DO UPDATE SET
        title = excluded.title, artist = excluded.artist, album = excluded.album, tags = excluded.tags,
        language = excluded.language, audio_url = excluded.audio_url, cover_url = excluded.cover_url,
        share_url = excluded.share_url, license_url = excluded.license_url,
        position = excluded.position, synced_at = excluded.synced_at
    `,
    args: [
      String(track.id), track.name || 'ไม่มีชื่อเพลง', track.artist_name || 'ไม่ทราบศิลปิน', track.album_name || null,
      tags, language, track.audio, track.image || track.album_image || null, track.shareurl,
      track.license_ccurl || null, position, syncedAt,
    ],
  };
}

async function runSync() {
  const syncedAt = Date.now();

  // ไทยไม่เกินครึ่งหนึ่ง ที่เหลือเป็นสากล ถ้าเพลงไทยมีไม่ถึงครึ่งหรือไม่มีเลย ให้เพลงสากลเติมจนครบ
  const found = new Map();
  await collect(found, TOTAL_SONGS / 2, 'thai', { lang: 'th' });
  const thaiCount = found.size;
  await collect(found, TOTAL_SONGS, 'international', {});
  if (found.size === 0) throw new Error('Jamendo ไม่ส่งเพลงกลับมาเลย');

  // เพลงที่หลุดจาก 5,000 อันดับแต่ยังอยู่ในเพลย์ลิสต์ของผู้ใช้ ต้องอัปเดตต่อ ไม่ให้หายไปจากเพลย์ลิสต์
  const saved = await db.all(`
    SELECT DISTINCT t.track_id, t.language FROM playlist_jamendo_tracks p
    JOIN jamendo_tracks t ON t.track_id = p.track_id
  `);
  const missing = new Map(saved.filter((r) => !found.has(r.track_id)).map((r) => [r.track_id, r.language]));
  const ids = [...missing.keys()];
  const extras = [];
  for (let i = 0; i < ids.length; i += 50) {
    const page = await fetchTracks({ id: ids.slice(i, i + 50).join(' ') });
    for (const track of page) {
      if (track.audio && track.shareurl) extras.push({ track, language: missing.get(String(track.id)) || 'international' });
    }
  }

  const statements = [...found.values(), ...extras].map((item, i) => upsertStatement(item, i, syncedAt));
  for (let i = 0; i < statements.length; i += 200) {
    await db.client.batch(statements.slice(i, i + 200), 'write');
  }

  // ลบเพลงที่ Jamendo เอาออกแล้วหรือหลุดอันดับ แต่ถ้าได้เพลงมาน้อยผิดปกติให้เก็บของเดิมไว้ก่อน
  const { total } = await db.get(`SELECT COUNT(*) AS total FROM jamendo_tracks`);
  if (statements.length >= Number(total) / 2) {
    await db.client.batch([
      { sql: `DELETE FROM playlist_jamendo_tracks WHERE track_id IN (SELECT track_id FROM jamendo_tracks WHERE synced_at < ?)`, args: [syncedAt] },
      { sql: `DELETE FROM jamendo_tracks WHERE synced_at < ?`, args: [syncedAt] },
    ], 'write');
  }

  console.log(`🎵 อัปเดตคลัง Jamendo แล้ว: ไทย ${thaiCount} เพลง สากล ${found.size - thaiCount} เพลง`);
  return { thai: thaiCount, international: found.size - thaiCount };
}

function syncJamendo() {
  if (!syncing) syncing = runSync().finally(() => { syncing = null; });
  return syncing;
}

// อัปเดตวันละครั้ง (ราว 25-40 คำขอต่อครั้ง จากโควตา 35,000 ต่อเดือน)
function startJamendoSync() {
  if (!process.env.JAMENDO_CLIENT_ID) {
    console.log('ℹ️ ยังไม่ได้ตั้ง JAMENDO_CLIENT_ID จึงไม่ดึงเพลงจาก Jamendo');
    return;
  }
  const check = async () => {
    try {
      const { last } = await db.get(`SELECT MAX(synced_at) AS last FROM jamendo_tracks`);
      if (!last || Date.now() - Number(last) >= SYNC_EVERY_MS) await syncJamendo();
    } catch (err) {
      console.error('Jamendo sync error:', err.message);
    }
  };
  check();
  setInterval(check, 60 * 60 * 1000).unref();
}

module.exports = { initJamendoTables, startJamendoSync, syncJamendo };
