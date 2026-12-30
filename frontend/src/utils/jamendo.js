// เพลงจาก Jamendo ไม่ได้อยู่ในตาราง songs จึงใช้รหัสแบบ "jamendo:<track id>"
export function isJamendoSong(song) {
  return (
    song?.source_type === 'jamendo' ||
    (typeof song?.id === 'string' && song.id.startsWith('jamendo:'))
  );
}

export function getJamendoUrl(song) {
  return song?.jamendo_url || 'https://www.jamendo.com';
}

// รวมเพลงในเว็บกับเพลง Jamendo ที่โหลดมาแล้วเป็นรายการเดียวตามลำดับที่เลือก
// ทั้งสองรายการเรียงมาจาก API แล้ว จึงแค่สลับแทรกกัน
export function mergeSongs(siteSongs, jamendoSongs, sort, jamendoHasMore) {
  const siteFirst = (a, b) => {
    if (sort === 'popular') return (a.play_count || 0) >= (b.play_count || 0);
    if (sort === 'title') return (a.title || '') <= (b.title || '');
    return true; // มาใหม่ล่าสุด: เพลงที่อัปโหลดเองขึ้นก่อน
  };
  const merged = [];
  let i = 0;
  for (const track of jamendoSongs) {
    while (i < siteSongs.length && siteFirst(siteSongs[i], track)) merged.push(siteSongs[i++]);
    merged.push(track);
  }
  // เพลงในเว็บที่ต้องอยู่หลังเพลง Jamendo ที่ยังไม่ได้โหลด รอไว้ก่อนเพื่อไม่ให้ลำดับสลับทีหลัง
  return jamendoHasMore ? merged : merged.concat(siteSongs.slice(i));
}
