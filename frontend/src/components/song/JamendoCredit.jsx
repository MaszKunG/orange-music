import React from 'react';
import { ExternalLink } from 'lucide-react';
import { getJamendoUrl } from '../../utils/jamendo';

// ลิงก์เครดิตกลับไปหน้าเพลงบน Jamendo (เป็นเงื่อนไขการใช้ API ห้ามตัดออก)
export default function JamendoCredit({ song, className = '' }) {
  return (
    <a
      href={getJamendoUrl(song)}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      title={`เปิด "${song.title}" บน Jamendo`}
      className={`inline-flex items-center space-x-1 whitespace-nowrap text-text-sub hover:text-orange-400 underline underline-offset-2 transition-colors ${className}`}
    >
      <span>จาก Jamendo</span>
      <ExternalLink className="w-3 h-3 flex-shrink-0" />
    </a>
  );
}
