import React, { useState, useEffect } from 'react';
import { Disc3 } from 'lucide-react';
import { api } from '../../services/api';
import SongCard from './SongCard';

const PAGE_SIZE = 20;

// compact = แสดงแถวสั้น ๆ ในแท็บ "ทั้งหมด"
export default function JamendoResults({ query, language = 'all', compact = false, onShowAll }) {
  const [songs, setSongs] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'error'
  const [loadingMore, setLoadingMore] = useState(false);
  const term = query.trim();

  const fetchPage = (offset) => {
    const params = new URLSearchParams({ limit: compact ? 4 : PAGE_SIZE, offset });
    if (term) params.append('search', term);
    if (language !== 'all') params.append('language', language);
    return api.get(`/jamendo/tracks?${params.toString()}`);
  };

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    // รอให้พิมพ์จบก่อนค่อยค้น
    const timer = setTimeout(async () => {
      try {
        const res = await fetchPage(0);
        if (cancelled) return;
        setSongs(res.songs || []);
        setHasMore(Boolean(res.has_more));
        setStatus('ready');
      } catch (err) {
        if (!cancelled) setStatus('error');
      }
    }, term ? 300 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [term, language, compact]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadMore = async () => {
    try {
      setLoadingMore(true);
      const res = await fetchPage(songs.length);
      setSongs((prev) => [...prev, ...(res.songs || [])]);
      setHasMore(Boolean(res.has_more));
    } catch (err) {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  };

  // ในแท็บ "ทั้งหมด" ถ้าไม่มีผลลัพธ์ก็ไม่ต้องแสดงหัวข้อเปล่า
  if (compact && (status === 'error' || (status === 'ready' && songs.length === 0))) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-white flex items-center space-x-2">
            <Disc3 className="w-4 h-4 text-orange-500" />
            <span>{term ? 'เพลงจาก Jamendo' : 'เพลงยอดนิยมจาก Jamendo'}</span>
          </h3>
          <p className="text-xs text-text-sub mt-0.5">เพลงของศิลปินอิสระ ฟังฟรี แยกจากเพลงในเว็บของเรา</p>
        </div>
        {compact && onShowAll && (
          <button
            type="button"
            onClick={onShowAll}
            className="text-xs font-bold text-orange-400 hover:underline whitespace-nowrap"
          >
            ดูทั้งหมด
          </button>
        )}
      </div>

      {status === 'loading' ? (
        <div className="text-center py-12 text-text-muted text-sm">กำลังค้นหาใน Jamendo...</div>
      ) : status === 'error' ? (
        <div className="text-center py-12 bg-dark-surface rounded-2xl border border-dark-border p-6">
          <p className="text-sm font-semibold text-white">โหลดเพลงจาก Jamendo ไม่ได้ในตอนนี้</p>
          <p className="text-xs text-text-sub mt-1">เพลงในเว็บยังฟังได้ตามปกติ ลองใหม่อีกครั้งภายหลัง</p>
        </div>
      ) : songs.length === 0 ? (
        <div className="text-center py-12 bg-dark-surface rounded-2xl border border-dark-border p-6">
          <p className="text-sm font-semibold text-white">{!term && language === 'thai' ? 'ยังไม่มีเพลงไทยจาก Jamendo' : 'ไม่พบเพลงนี้ใน Jamendo'}</p>
          <p className="text-xs text-text-sub mt-1">ลองค้นด้วยภาษาอังกฤษ หรือแนวเพลง เช่น piano, lofi, acoustic</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {songs.map((song) => (
              <SongCard key={song.id} song={song} playlist={songs} />
            ))}
          </div>
          {!compact && hasMore && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={loadMore}
                disabled={loadingMore}
                className="px-5 py-2 rounded-full bg-dark-card hover:bg-dark-elevated text-orange-400 border border-orange-500/30 text-xs font-bold disabled:opacity-60"
              >
                {loadingMore ? 'กำลังโหลด...' : 'โหลดเพลงเพิ่ม'}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
