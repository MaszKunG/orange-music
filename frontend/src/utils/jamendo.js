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
