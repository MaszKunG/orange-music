const db = require('../config/database');
const { THAI, toKey, splitTitle, countNames, parseSong, sameName } = require('../utils/youtubeTitle');

// รวมเพลงไทยยอดนิยมจาก YouTube ผ่าน API ทางการ เก็บแค่ลิงก์กับข้อมูลเพลง
// รายการที่หาได้จะพักไว้ให้แอดมินดูก่อน ยังไม่ขึ้นเว็บจนกว่าจะกดเพิ่ม
const API_BASE = process.env.YOUTUBE_API_BASE || 'https://www.googleapis.com/youtube/v3';
const TARGET_SONGS = 3000;
const MIN_VIEWS = 100000;
const MAX_UPLOADS_PER_CHANNEL = 4000;
const MAX_UNITS_PER_RUN = 8000; // โควตาฟรี 10,000 หน่วยต่อวัน เผื่อไว้ให้การรีเฟรช
const MAX_SEARCHES_PER_RUN = 90; // ค้นหาได้วันละ 100 ครั้ง
const DAY_MS = 24 * 60 * 60 * 1000;
const REFRESH_AFTER_MS = 25 * DAY_MS; // กฎ YouTube: ข้อมูลที่เก็บต้องรีเฟรชหรือลบภายใน 30 วัน
const THAI_CATEGORY_ID = 'C007';

const SEED_HANDLES = [
  'gmmgrammy', 'grammygoldofficial', 'genierock', 'rsmusic-xthailand', 'grammybig',
  'tmgrecord', 'youngohm', 'illslickthelegandary', 'phaiboon_sangduanofficial', 'pordeemuanstudio',
];

const SEARCHES = [
  'เพลงไทย official mv', 'เพลงไทยฮิต official mv', 'เพลงป๊อปไทย official mv', 'เพลงร็อคไทย official mv',
  'เพลงอินดี้ไทย official mv', 'เพลงแร็พไทย official mv', 'เพลงฮิปฮอปไทย official mv', 'เพลงลูกทุ่ง official mv',
  'เพลงลูกทุ่งอีสาน official mv', 'เพลงหมอลำ official mv', 'เพลงเพื่อชีวิต official', 'เพลงใต้ official mv',
  'เพลงคำเมือง official mv', 'เพลงรัก official mv ไทย', 'เพลงเศร้า อกหัก official mv', 'เพลงประกอบละคร official mv',
  'เพลงประกอบซีรีส์ไทย official mv', 'เพลงไทยยุค 90 official', 'เพลงเก่า แกรมมี่ official', 'เพลงเก่า อาร์เอส official',
  'เพลงสตริง ยุค 2000 official mv', 'วงดนตรีไทย official mv', 'นักร้องหญิงไทย official mv', 'นักร้องชายไทย official mv',
  't-pop official mv', 'เพลงไทย official audio', 'เพลงไทย official lyric video', 'เพลงแดนซ์ไทย official mv',
  'เพลงอาร์แอนด์บีไทย official mv', 'เพลงรำวง official mv',
];

const NOT_A_SONG = /รวมเพลง|รวมฮิต|เพลงฮิตติด|nonstop|non-stop|non stop|เมดเล่ย์|medley|playlist|เพลย์ลิสต์|teaser|ทีเซอร์|trailer|ตัวอย่าง|karaoke|คาราโอเกะ|backing track|instrumental|reaction|รีแอค|behind the|เบื้องหลัง|making of|interview|สัมภาษณ์|แปลไทย|แปลเพลง|ซับไทย|thaisub|highlight|ไฮไลท์|สอนเต้น|dance practice|dance performance|dance version|dance cover|\bcover\b|คัฟเวอร์|เพลงเด็ก|นิทาน|fancam|spoil|\blive\b|แสดงสด|บันทึกการแสดงสด|คอนเสิร์ต|concert|sped up|slowed|8d audio|\bep\.?\s*\d+/i;

const state = { running: null, step: '', units: 0, searches: 0, error: null, finishedAt: null };
let selectionCache = null;

async function initYouTubeTables() {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS youtube_channels (
      channel_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      uploads_id TEXT NOT NULL,
      excluded INTEGER NOT NULL DEFAULT 0,
      scanned_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS youtube_candidates (
      video_id TEXT PRIMARY KEY,
      raw_title TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      channel_title TEXT NOT NULL,
      view_count INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'candidate',
      song_id TEXT,
      fetched_at INTEGER NOT NULL
    );
  `);
}

class QuotaError extends Error {}

const IMPORT_BATCH = 50;

// การต่อ Turso หลุดเป็นครั้งคราว การค้นหานานหลายสิบนาทีจึงต้องลองใหม่ได้ (ทุกคำสั่งที่ใช้เขียนซ้ำได้ผลเดิม)
async function withRetry(action) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (err) {
      if (attempt >= 5) throw err;
      console.error('Database call failed, retrying:', err.message, err.cause?.code || err.cause?.message || '');
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
}

async function callApi(resource, params) {
  if (resource === 'search') state.searches += 1;
  else if (state.units >= MAX_UNITS_PER_RUN) throw new QuotaError('ใช้โควตา YouTube ของรอบนี้ครบแล้ว');
  else state.units += 1;

  for (let attempt = 1; ; attempt++) {
    let res;
    let data;
    try {
      res = await fetch(`${API_BASE}/${resource}?${new URLSearchParams(params)}`, {
        // ส่ง key ใน header เพื่อไม่ให้ไปโผล่ใน URL หรือ log
        headers: { 'X-Goog-Api-Key': process.env.YOUTUBE_API_KEY.trim() },
        signal: AbortSignal.timeout(20000),
      });
      data = await res.json();
    } catch (err) {
      if (attempt >= 3) throw new Error('เชื่อมต่อ YouTube ไม่ได้');
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
      continue;
    }
    if (res.ok) return data;
    const reason = data.error?.errors?.[0]?.reason || '';
    if (/quota|rateLimit/i.test(reason) || res.status === 429) throw new QuotaError('โควตา YouTube ของวันนี้หมดแล้ว');
    if (res.status >= 500 && attempt < 3) {
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
      continue;
    }
    const error = new Error(`YouTube ตอบกลับ ${res.status}: ${data.error?.message || reason}`);
    error.status = res.status;
    throw error;
  }
}

function toSeconds(duration) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(duration || '');
  return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0;
}

// เล่นบนเว็บเราได้จริงในไทย
function isPlayable({ status, contentDetails }) {
  const region = contentDetails?.regionRestriction;
  if (region?.blocked?.includes('TH') || (region?.allowed && !region.allowed.includes('TH'))) return false;
  if (contentDetails?.contentRating?.ytRating === 'ytAgeRestricted') return false;
  return Boolean(status?.embeddable) && status.privacyStatus === 'public';
}

function isThaiSong(video) {
  const { snippet, contentDetails, status, statistics } = video;
  const seconds = toSeconds(contentDetails?.duration);
  return (
    isPlayable(video) &&
    snippet.categoryId === '10' &&
    snippet.liveBroadcastContent === 'none' &&
    contentDetails.licensedContent === true && // เจ้าของลิขสิทธิ์เป็นคนลงเอง ไม่ใช่คลิปที่คนอื่นเอามาลงซ้ำ
    !status.madeForKids &&
    seconds >= 90 && seconds <= 600 &&
    Number(statistics?.viewCount || 0) >= MIN_VIEWS &&
    (THAI.test(snippet.title) || /^th/.test(snippet.defaultAudioLanguage || '')) &&
    !NOT_A_SONG.test(snippet.title)
  );
}

async function fetchVideos(ids) {
  const videos = [];
  for (let i = 0; i < ids.length; i += 50) {
    const page = await callApi('videos', {
      part: 'snippet,contentDetails,status,statistics', id: ids.slice(i, i + 50).join(','), maxResults: '50',
    });
    videos.push(...(page.items || []));
  }
  return videos;
}

async function saveCandidates(videos) {
  const now = Date.now();
  const statements = videos.map((v) => ({
    sql: `
      INSERT INTO youtube_candidates (video_id, raw_title, channel_id, channel_title, view_count, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(video_id) DO UPDATE SET
        raw_title = excluded.raw_title, channel_title = excluded.channel_title,
        view_count = excluded.view_count, fetched_at = excluded.fetched_at
    `,
    args: [v.id, v.snippet.title, v.snippet.channelId, v.snippet.channelTitle, Number(v.statistics.viewCount), now],
  }));
  for (let i = 0; i < statements.length; i += 200) {
    await withRetry(() => db.client.batch(statements.slice(i, i + 200), 'write'));
  }
}

async function saveChannels(items) {
  const statements = (items || [])
    .filter((c) => c.contentDetails?.relatedPlaylists?.uploads)
    .map((c) => ({
      sql: `INSERT INTO youtube_channels (channel_id, title, uploads_id) VALUES (?, ?, ?)
            ON CONFLICT(channel_id) DO UPDATE SET title = excluded.title, uploads_id = excluded.uploads_id`,
      args: [c.id, c.snippet.title, c.contentDetails.relatedPlaylists.uploads],
    }));
  if (statements.length) await withRetry(() => db.client.batch(statements, 'write'));
}

async function findChannels() {
  for (const handle of SEED_HANDLES) {
    const page = await callApi('channels', { part: 'snippet,contentDetails', forHandle: `@${handle}` });
    await saveChannels(page.items);
  }
  // ค้นเพลงที่ยอดวิวสูงตามแนวเพลง แล้วใช้ช่องที่เจอเป็นแหล่งเพลงต่อ
  for (const [i, q] of SEARCHES.entries()) {
    state.step = `ค้นหาช่องเพลงไทย (${i + 1}/${SEARCHES.length})`;
    let pageToken;
    for (let page = 0; page < 3 && state.searches < MAX_SEARCHES_PER_RUN; page++) {
      let result;
      try {
        result = await callApi('search', {
          part: 'snippet', q, type: 'video', videoCategoryId: '10', videoEmbeddable: 'true', order: 'viewCount',
          regionCode: 'TH', relevanceLanguage: 'th', maxResults: '50', ...(pageToken && { pageToken }),
        });
      } catch (err) {
        if (err instanceof QuotaError) return; // โควตาค้นหาแยกต่างหาก ยังไล่ดูช่องที่เจอแล้วต่อได้
        throw err;
      }
      const ids = [...new Set((result.items || []).map((r) => r.id?.videoId).filter(Boolean))];
      const songs = (await fetchVideos(ids)).filter(isThaiSong);
      await saveCandidates(songs);
      const known = new Set((await withRetry(() => db.all(`SELECT channel_id FROM youtube_channels`))).map((r) => r.channel_id));
      const fresh = [...new Set(songs.map((v) => v.snippet.channelId))].filter((id) => !known.has(id));
      if (fresh.length) {
        const channels = await callApi('channels', { part: 'snippet,contentDetails', id: fresh.join(','), maxResults: '50' });
        await saveChannels(channels.items);
      }
      pageToken = result.nextPageToken;
      if (!pageToken) break;
    }
  }
}

async function scanChannels() {
  const channels = await withRetry(() => db.all(`
    SELECT ch.channel_id, ch.title, ch.uploads_id,
      (SELECT COALESCE(SUM(view_count), 0) FROM youtube_candidates c WHERE c.channel_id = ch.channel_id) AS views
    FROM youtube_channels ch
    WHERE ch.excluded = 0 AND (ch.scanned_at IS NULL OR ch.scanned_at < ?)
    ORDER BY views DESC
  `, [Date.now() - REFRESH_AFTER_MS]));

  for (const [i, channel] of channels.entries()) {
    state.step = `ดูเพลงในช่อง ${channel.title} (${i + 1}/${channels.length})`;
    let pageToken;
    for (let seen = 0; seen < MAX_UPLOADS_PER_CHANNEL; seen += 50) {
      let page;
      try {
        page = await callApi('playlistItems', {
          part: 'contentDetails', playlistId: channel.uploads_id, maxResults: '50', ...(pageToken && { pageToken }),
        });
      } catch (err) {
        if (err.status === 404) break; // ช่องที่ไม่มีคลิปสาธารณะ
        throw err;
      }
      const ids = (page.items || []).map((item) => item.contentDetails.videoId);
      if (ids.length) await saveCandidates((await fetchVideos(ids)).filter(isThaiSong));
      pageToken = page.nextPageToken;
      if (!pageToken) break;
    }
    await withRetry(() => db.run(`UPDATE youtube_channels SET scanned_at = ? WHERE channel_id = ?`, [Date.now(), channel.channel_id]));
    selectionCache = null;
  }
}

function startCollect() {
  if (!process.env.YOUTUBE_API_KEY) throw new Error('ยังไม่ได้ตั้ง YOUTUBE_API_KEY ใน Render');
  if (state.running) return;
  Object.assign(state, { step: 'เริ่มค้นหา', units: 0, searches: 0, error: null, finishedAt: null });
  state.running = (async () => {
    try {
      await findChannels();
      await scanChannels();
    } catch (err) {
      state.error = err.message;
      console.error('YouTube collect error:', err.message);
    } finally {
      Object.assign(state, { running: null, step: '', finishedAt: Date.now() });
      selectionCache = null;
    }
  })();
}

// เลือกเพลงยอดวิวสูงสุดที่ไม่ซ้ำกันเอง และไม่ซ้ำกับเพลงที่มีในเว็บแล้ว
async function selectSongs() {
  if (selectionCache) return selectionCache;
  const [videos, existing, imported] = await Promise.all([
    db.all(`
      SELECT c.video_id, c.raw_title, c.channel_id, c.channel_title, c.view_count
      FROM youtube_candidates c LEFT JOIN youtube_channels ch ON ch.channel_id = c.channel_id
      WHERE c.status = 'candidate' AND COALESCE(ch.excluded, 0) = 0
      ORDER BY c.view_count DESC
    `),
    db.all(`SELECT title, artist, audio_path FROM songs`),
    db.get(`SELECT COUNT(*) AS n FROM youtube_candidates WHERE status = 'imported'`),
  ]);

  const existingVideos = new Set();
  const existingTitles = new Set();
  for (const song of existing) {
    if (String(song.audio_path).startsWith('youtube:')) existingVideos.add(song.audio_path.slice(8));
    const artistKey = toKey(song.artist);
    // ชื่อที่บันทึกไว้อาจยังมีชื่อศิลปินติดอยู่ เช่น "QLER - จีบ"
    for (const key of [song.title, ...splitTitle(song.title)].map(toKey)) {
      if (key.length > 1 && key !== artistKey) existingTitles.add(key);
    }
  }

  const nameCounts = countNames(videos);
  for (const { artist } of existing) nameCounts.set(toKey(artist), (nameCounts.get(toKey(artist)) || 0) + 1);
  const artistsByTitle = new Map();
  const songs = [];
  let alreadyInSite = 0;
  let duplicates = 0;
  for (const video of videos) {
    const { title, artist } = parseSong(video, nameCounts);
    const titleKey = toKey(title);
    const artistKey = toKey(artist);
    if (existingVideos.has(video.video_id) || [titleKey, ...splitTitle(video.raw_title).map(toKey)].some((k) => existingTitles.has(k))) {
      alreadyInSite += 1;
      continue;
    }
    // เพลงคนละเพลงใช้ชื่อเดียวกันได้ จึงนับว่าซ้ำเมื่อศิลปินตรงกันด้วย
    const artists = artistsByTitle.get(titleKey) || [];
    if (!titleKey || artists.some((a) => a === artistKey || sameName(a, artistKey))) {
      duplicates += 1;
      continue;
    }
    artistsByTitle.set(titleKey, [...artists, artistKey]);
    songs.push({ ...video, title, artist });
  }
  // เป้า 3,000 นับรวมเพลงที่เพิ่มไปแล้ว กดเพิ่มซ้ำจึงไม่เกินเป้า
  const remaining = Math.max(TARGET_SONGS - Number(imported.n), 0);
  selectionCache = { songs: songs.slice(0, remaining), eligible: songs.length, alreadyInSite, duplicates };
  return selectionCache;
}

async function getStatus() {
  const { songs, eligible, alreadyInSite, duplicates } = await selectSongs();
  const byChannel = new Map();
  for (const s of songs) {
    const row = byChannel.get(s.channel_id) || { channel_id: s.channel_id, title: s.channel_title, count: 0 };
    row.count += 1;
    byChannel.set(s.channel_id, row);
  }
  const waiting = await db.get(`SELECT COUNT(*) AS n FROM youtube_channels WHERE excluded = 0 AND scanned_at IS NULL`);
  const imported = await db.get(`SELECT COUNT(*) AS n FROM youtube_candidates WHERE status = 'imported'`);
  return {
    configured: Boolean(process.env.YOUTUBE_API_KEY),
    running: Boolean(state.running),
    step: state.step,
    error: state.error,
    finished_at: state.finishedAt,
    target: TARGET_SONGS,
    selected: songs.length,
    eligible,
    already_in_site: alreadyInSite,
    duplicates,
    channels_waiting: Number(waiting.n),
    imported: Number(imported.n),
    channels: [...byChannel.values()].sort((a, b) => b.count - a.count),
    excluded_channels: await db.all(`SELECT channel_id, title FROM youtube_channels WHERE excluded = 1 ORDER BY title`),
  };
}

async function setVideoExcluded(videoId) {
  await db.run(`UPDATE youtube_candidates SET status = 'excluded' WHERE video_id = ? AND status = 'candidate'`, [videoId]);
  selectionCache = null;
}

async function setChannelExcluded(channelId, excluded) {
  await db.run(`UPDATE youtube_channels SET excluded = ? WHERE channel_id = ?`, [excluded ? 1 : 0, channelId]);
  selectionCache = null;
}

let importing = false;

async function importSelected(adminId) {
  if (state.running) throw new Error('กำลังค้นหาเพลงอยู่ รอให้เสร็จก่อน');
  if (importing) throw new Error('กำลังเพิ่มเพลงอยู่แล้ว');
  importing = true;
  try {
    selectionCache = null; // เทียบกับเพลงในเว็บ ณ ตอนที่กดเพิ่ม
    const { songs } = await withRetry(selectSongs);
    const row = await withRetry(() => db.get(`SELECT MAX(CAST(SUBSTR(song_id, 2) AS INTEGER)) AS last FROM songs WHERE song_id GLOB 'S[0-9]*'`));
    const reviewedAt = new Date().toISOString();
    let next = Number(row.last || 0);
    let added = 0;
    // แต่ละชุดสำเร็จหรือล้มเหลวพร้อมกัน ถ้าหลุดกลางทางจะลองชุดเดิมใหม่
    // NOT EXISTS กันเพลงซ้ำในกรณีที่บันทึกไปแล้วแต่คำตอบจากฐานข้อมูลหาย
    for (let i = 0; i < songs.length; i += IMPORT_BATCH) {
      const chunk = songs.slice(i, i + IMPORT_BATCH);
      const statements = chunk.flatMap((s) => {
        const songId = `S${String(++next).padStart(3, '0')}`;
        return [
          {
            sql: `INSERT INTO songs (song_id, title, artist, category_id, uploader_id, audio_path, cover_path, play_count,
                    status, reviewed_by, reviewed_at, youtube_id, source_type, language)
                  SELECT ?, ?, ?, (SELECT category_id FROM categories WHERE category_id = ?), ?, ?, ?, 0, 'approved', ?, ?, ?, 'youtube', 'thai'
                  WHERE NOT EXISTS (SELECT 1 FROM songs WHERE audio_path = ?)`,
            args: [songId, s.title, s.artist, THAI_CATEGORY_ID, adminId, `youtube:${s.video_id}`,
              `https://i.ytimg.com/vi/${s.video_id}/hqdefault.jpg`, adminId, reviewedAt, s.video_id, `youtube:${s.video_id}`],
          },
          { sql: `UPDATE youtube_candidates SET status = 'imported', song_id = ? WHERE video_id = ?`, args: [songId, s.video_id] },
        ];
      });
      await withRetry(() => db.client.batch(statements, 'write'));
      added += chunk.length;
    }
    return added;
  } finally {
    importing = false;
    selectionCache = null;
  }
}

// รีเฟรชเพลงที่เพิ่มไปแล้ว ซ่อนเพลงที่ YouTube ลบหรือเล่นไม่ได้แล้ว และทิ้งรายการพักไว้ที่เก่าเกินกำหนด
async function refreshOldData() {
  const cutoff = Date.now() - REFRESH_AFTER_MS;
  await db.run(`DELETE FROM youtube_candidates WHERE status = 'candidate' AND fetched_at < ?`, [cutoff]);
  await db.run(`DELETE FROM youtube_channels WHERE excluded = 0 AND scanned_at < ?`, [cutoff]);
  // เพลงที่แอดมินตัดออก จำไว้แค่รหัสเพื่อไม่ให้กลับมาอีก
  await db.run(`UPDATE youtube_candidates SET raw_title = '', channel_title = '' WHERE status = 'excluded' AND fetched_at < ?`, [cutoff]);
  const old = await db.all(`SELECT video_id, song_id FROM youtube_candidates WHERE status = 'imported' AND fetched_at < ?`, [cutoff]);
  selectionCache = null;
  for (let i = 0; i < old.length; i += 50) {
    const chunk = old.slice(i, i + 50);
    const found = new Map((await fetchVideos(chunk.map((r) => r.video_id))).map((v) => [v.id, v]));
    if (found.size === 0) throw new Error('YouTube ไม่ส่งข้อมูลเพลงกลับมา จึงยังไม่ซ่อนเพลงใด');
    const now = Date.now();
    await db.client.batch(chunk.map(({ video_id: id, song_id: songId }) => {
      const video = found.get(id);
      return video && isPlayable(video)
        ? {
          sql: `UPDATE youtube_candidates SET raw_title = ?, channel_title = ?, view_count = ?, fetched_at = ? WHERE video_id = ?`,
          args: [video.snippet.title, video.snippet.channelTitle, Number(video.statistics?.viewCount || 0), now, id],
        }
        : {
          sql: `UPDATE songs SET status = 'rejected', reject_reason = 'วิดีโอถูกลบหรือเล่นบนเว็บไม่ได้แล้ว' WHERE song_id = ?`,
          args: [songId],
        };
    }), 'write');
    const gone = chunk.filter((r) => !found.has(r.video_id) || !isPlayable(found.get(r.video_id)));
    if (gone.length) {
      await db.client.batch(gone.map((r) => ({ sql: `DELETE FROM youtube_candidates WHERE video_id = ?`, args: [r.video_id] })), 'write');
    }
  }
}

function startYouTubeRefresh() {
  if (!process.env.YOUTUBE_API_KEY) {
    console.log('ℹ️ ยังไม่ได้ตั้ง YOUTUBE_API_KEY จึงไม่ค้นเพลงไทยจาก YouTube');
    return;
  }
  const check = async () => {
    if (state.running || importing) return;
    try {
      state.units = 0;
      await refreshOldData();
    } catch (err) {
      console.error('YouTube refresh error:', err.message);
    }
  };
  check();
  setInterval(check, 6 * 60 * 60 * 1000).unref();
}

module.exports = {
  initYouTubeTables, startYouTubeRefresh, refreshOldData, startCollect, getStatus, selectSongs,
  setVideoExcluded, setChannelExcluded, importSelected,
};
