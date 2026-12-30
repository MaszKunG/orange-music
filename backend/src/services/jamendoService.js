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

async function requestTracks(params) {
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

// Jamendo ตอบ Internal Error เป็นครั้งคราว จึงลองใหม่ก่อนยอมแพ้
async function fetchTracks(params) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await requestTracks(params);
    } catch (err) {
      if (attempt >= 4) throw err;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
}

// เติมเพลงลงใน found จนครบหรือจน Jamendo ไม่มีเพลงให้อีก
async function collect(found) {
  for (let offset = 0; found.size < TOTAL_SONGS; offset += PAGE_SIZE) {
    const page = await fetchTracks({ order: 'popularity_total', offset: String(offset) });
    if (page.length === 0) break;
    for (const track of page) {
      if (found.size >= TOTAL_SONGS) break;
      if (track.audio && track.shareurl && !found.has(String(track.id))) {
        found.set(String(track.id), track);
      }
    }
  }
}

function upsertStatement(track, position, syncedAt) {
  const tags = Object.values(track.musicinfo?.tags || {}).flat().join(' ');
  return {
    sql: `
      INSERT INTO jamendo_tracks
        (track_id, title, artist, album, tags, audio_url, cover_url, share_url, license_url, position, synced_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(track_id) DO UPDATE SET
        title = excluded.title, artist = excluded.artist, album = excluded.album, tags = excluded.tags,
        audio_url = excluded.audio_url, cover_url = excluded.cover_url,
        share_url = excluded.share_url, license_url = excluded.license_url,
        position = excluded.position, synced_at = excluded.synced_at
    `,
    args: [
      String(track.id), track.name || 'ไม่มีชื่อเพลง', track.artist_name || 'ไม่ทราบศิลปิน', track.album_name || null,
      tags, track.audio, track.image || track.album_image || null, track.shareurl,
      track.license_ccurl || null, position, syncedAt,
    ],
  };
}

async function runSync() {
  const syncedAt = Date.now();

  // เอาเพลงสากลที่นิยมที่สุดทั้งหมด เพราะ Jamendo มีเพลงที่ระบุเป็นภาษาไทยแค่ 6 เพลง (ธ.ค. 2569)
  const found = new Map();
  await collect(found);
  if (found.size === 0) throw new Error('Jamendo ไม่ส่งเพลงกลับมาเลย');

  // เพลงที่หลุดจาก 5,000 อันดับแต่ยังอยู่ในเพลย์ลิสต์ของผู้ใช้ ต้องอัปเดตต่อ ไม่ให้หายไปจากเพลย์ลิสต์
  const saved = await db.all(`
    SELECT DISTINCT track_id FROM playlist_jamendo_tracks
  `);
  const ids = saved.map((r) => r.track_id).filter((id) => !found.has(id));
  const extras = [];
  for (let i = 0; i < ids.length; i += 50) {
    const page = await fetchTracks({ id: ids.slice(i, i + 50).join(' ') });
    for (const track of page) {
      if (track.audio && track.shareurl) extras.push(track);
    }
  }

  const statements = [...found.values(), ...extras].map((track, i) => upsertStatement(track, i, syncedAt));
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

  console.log(`🎵 อัปเดตคลัง Jamendo แล้ว: ${found.size} เพลง`);
}

function syncJamendo() {
  if (!syncing) syncing = runSync().finally(() => { syncing = null; });
  return syncing;
}

// อัปเดตวันละครั้ง (ราว 25-30 คำขอต่อครั้ง จากโควตา 35,000 ต่อเดือน)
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
