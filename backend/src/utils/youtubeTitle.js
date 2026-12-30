// แยกชื่อเพลงกับศิลปินจากชื่อคลิป YouTube และสร้างคีย์สำหรับเทียบเพลงซ้ำ

const THAI = /[\u0E00-\u0E7F]/;
const NOISE = /official|lyrics?|\bm\/?v\b|music\s*video|video|audio|visuali[sz]er|teaser|full\s*song|\bhd\b|\b4k\b|เนื้อเพลง|เพลงประกอบ|ost\b|100\s*x\s*100|ต้นฉบับ|original/i;
const BRACKETS = /\[[^\]]*\]|\([^)]*\)|「[^」]*」|【[^】]*】|『[^』]*』|<[^>]*>/g;
const LEADING_NOISE = /^\s*(official\s+(mv|audio)|\[?mv\]?|เพลง)\s+(?=\S)/i;
const TRAILING_NOISE = /[\s\-|:–—]*\b(official\s*)?(music\s*video|lyrics?\s*video|m\/?v|audio|lyrics?|visuali[sz]er|video|teaser)\b\s*(official|hd|4k)?[\s|]*$/i;

function tidy(text) {
  return String(text || '')
    .replace(/#\S+/g, ' ')
    .replace(/["“”'‘’]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-|:–—.,]+|[\s\-|:–—,]+$/g, '')
    .trim();
}

function stripNoise(raw) {
  let text = String(raw || '').replace(BRACKETS, (part) => (NOISE.test(part) ? ' ' : part));
  for (let previous = null; previous !== text; ) {
    previous = text;
    text = text.replace(TRAILING_NOISE, '').replace(/\bofficial[\s|]*$/i, '');
  }
  text = text
    .replace(/\|\s*official\s*(mv|audio|video)\b.*$/i, ' ')
    .replace(LEADING_NOISE, '')
    .replace(/[([]\s*[)\]]/g, ' ')
    .replace(/[([]\s*$/, ' ');
  return tidy(text);
}

// คีย์เทียบเพลง: เหลือเฉพาะตัวอักษรกับตัวเลข ไม่สนวงเล็บ ฟีเจอริง หรือเครื่องหมาย
function toKey(text) {
  return stripNoise(text)
    .replace(BRACKETS, ' ')
    .replace(/\b(feat|ft|prod)\b\.?.*$/i, ' ')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\u0E00-\u0E7Fa-z0-9]/g, '');
}

// ช่องทางการไทยใช้ทั้ง "ชื่อเพลง - ศิลปิน" และ "ศิลปิน - ชื่อเพลง"
function splitTitle(raw) {
  const text = stripNoise(raw);
  const match = text.match(/\s+[-–—|:≠]\s+|\s*[|｜]\s*|\s+[-–—:]|[-–—:]\s+|(?<=[\u0E00-\u0E7F])[-–—](?=[\u0E00-\u0E7F])/);
  if (!match || match.index === 0) return [text];
  const parts = [text.slice(0, match.index), text.slice(match.index + match[0].length)].map(tidy).filter(Boolean);
  return parts.length ? parts : [text];
}

function cleanChannel(name) {
  return tidy(String(name || '').replace(/\s*-\s*topic$/i, '').replace(/\b(official|channel|music|thailand|studio|records?)\b/gi, ' ')) || String(name || '');
}

const sameName = (a, b) => a.length > 1 && b.length > 1 && (a.includes(b) || b.includes(a));

// แยกศิลปินที่ร้องร่วมกันเป็นรายชื่อ เช่น "COCKTAIL X ตั๊ก ศิริพร" หรือ "JOEY PHUWASIT (โจอี้ ภูวศิษฐ์)"
function nameKeys(text) {
  const names = String(text)
    .replace(/\bost\b.*$/i, ' ')
    .split(/\s+x\s+|\s*[,&×/|:()[\]]\s*|\s*\b(?:feat|ft)\b\.?\s*/i)
    .map(toKey);
  return new Set([toKey(text), ...names].filter((key) => key.length > 1));
}

// นับว่าแต่ละชื่อน่าจะเป็นศิลปินแค่ไหน ช่องไทยส่วนใหญ่เขียนศิลปินไว้หลังชื่อเพลง จึงนับจากส่วนหลังเป็นหลัก
// ส่วนหน้านับเฉพาะชื่อที่โผล่ตั้งแต่ 5 คลิป เพราะเพลงคนละเพลงใช้ชื่อเดียวกันได้ เช่น "ยื้อ"
function countNames(videos) {
  const front = new Map();
  const back = new Map();
  const add = (counts, part) => nameKeys(part).forEach((key) => counts.set(key, (counts.get(key) || 0) + 1));
  for (const video of videos) {
    const parts = splitTitle(video.raw_title);
    if (parts.length < 2) continue;
    add(front, parts[0]);
    add(back, parts[1]);
  }
  for (const [key, count] of front) {
    if (count >= 5) back.set(key, (back.get(key) || 0) + count);
  }
  return back;
}

function parseSong(video, nameCounts) {
  const parts = splitTitle(video.raw_title);
  const channel = cleanChannel(video.channel_title);
  if (parts.length < 2) return { title: parts[0] || video.raw_title, artist: channel };
  const [first, second] = parts;
  const [firstKey, secondKey, channelKey] = [first, second, channel].map(toKey);
  let artistFirst;
  if (sameName(firstKey, channelKey) !== sameName(secondKey, channelKey)) {
    artistFirst = sameName(firstKey, channelKey);
  } else {
    const score = (part) => Math.max(0, ...[...nameKeys(part)].map((key) => nameCounts.get(key) || 0));
    artistFirst = score(first) >= 2 && score(first) > score(second);
  }
  return artistFirst ? { title: second, artist: first } : { title: first, artist: second };
}

module.exports = { THAI, toKey, splitTitle, countNames, parseSong, sameName };
