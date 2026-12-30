import React from 'react';
import { Disc3 } from 'lucide-react';
import { useJamendoTracks } from '../../hooks/useJamendoTracks';
import SongCard from './SongCard';
import LoadMoreSongs from './LoadMoreSongs';

export default function JamendoResults({ query }) {
  const { songs, hasMore, status, loadingMore, moreFailed, loadMore } = useJamendoTracks({ query });
  const term = query.trim();

  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-white flex items-center space-x-2">
            <Disc3 className="w-4 h-4 text-orange-500" />
            <span>{term ? 'เพลงจาก Jamendo' : 'เพลงยอดนิยมจาก Jamendo'}</span>
          </h3>
          <p className="text-xs text-text-sub mt-0.5">เพลงสากลของศิลปินอิสระ ฟังฟรี แยกจากเพลงในเว็บของเรา</p>
        </div>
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
          <p className="text-sm font-semibold text-white">ไม่พบเพลงนี้ใน Jamendo</p>
          <p className="text-xs text-text-sub mt-1">ลองค้นด้วยภาษาอังกฤษ หรือแนวเพลง เช่น piano, lofi, acoustic</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {songs.map((song) => (
              <SongCard key={song.id} song={song} playlist={songs} />
            ))}
          </div>
          {hasMore && <LoadMoreSongs loading={loadingMore} failed={moreFailed} onLoadMore={loadMore} />}
        </>
      )}
    </section>
  );
}
