import React, { useState, useEffect, useRef } from 'react';
import { ListMusic, Loader2, Search, X, ExternalLink } from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import ConfirmModal from '../../components/common/ConfirmModal';
import LoadMore from '../../components/song/LoadMore';

const CHANNELS_SHOWN = 24;
const num = (n) => Number(n || 0).toLocaleString();

export default function YouTubeImportPage() {
  const { showToast } = useToast();
  const [status, setStatus] = useState(null);
  const [songs, setSongs] = useState([]);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [showAllChannels, setShowAllChannels] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [importing, setImporting] = useState(false);
  const [loadError, setLoadError] = useState('');
  const wasRunning = useRef(false);

  const loadStatus = async () => {
    try {
      const res = await api.get('/admin/youtube');
      setStatus(res.status);
      setLoadError('');
      return res.status;
    } catch (err) {
      setLoadError(err.message || 'โหลดสถานะไม่สำเร็จ');
      return null;
    }
  };

  const loadSongs = async () => {
    try {
      const res = await api.get('/admin/youtube/songs');
      setSongs(res.songs);
      setTotal(res.total);
    } catch (err) {
      showToast(err.message || 'โหลดรายชื่อเพลงไม่สำเร็จ', 'error');
    }
  };

  const refresh = () => Promise.all([loadStatus(), loadSongs()]);

  useEffect(() => {
    refresh();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ถามสถานะเรื่อย ๆ ระหว่างค้นหา ซึ่งช่วยไม่ให้เซิร์ฟเวอร์ฟรีหลับไปกลางทางด้วย
  const running = Boolean(status?.running);
  useEffect(() => {
    if (wasRunning.current && !running) loadSongs();
    wasRunning.current = running;
    if (!running) return undefined;
    const timer = setInterval(loadStatus, 4000);
    return () => clearInterval(timer);
  }, [running]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (request, onDone) => {
    try {
      const res = await request();
      await onDone?.(res);
    } catch (err) {
      showToast(err.message || 'ทำรายการไม่สำเร็จ', 'error');
    }
  };

  const loadMore = async () => {
    setLoadingMore(true);
    await act(() => api.get(`/admin/youtube/songs?offset=${songs.length}`), (res) => {
      setSongs((prev) => {
        const seen = new Set(prev.map((s) => s.video_id));
        return [...prev, ...res.songs.filter((s) => !seen.has(s.video_id))];
      });
      setTotal(res.songs.length ? res.total : songs.length);
    });
    setLoadingMore(false);
  };

  const importAll = async () => {
    setConfirming(false);
    setImporting(true);
    await act(() => api.post('/admin/youtube/import'), (res) => showToast(res.message, 'success'));
    await refresh();
    setImporting(false);
  };

  if (!status) {
    return <div className="text-center py-20 text-text-muted text-sm">{loadError || 'กำลังโหลด...'}</div>;
  }

  const channels = showAllChannels ? status.channels : status.channels.slice(0, CHANNELS_SHOWN);
  const busy = running || importing;
  const complete = status.imported >= status.target;

  return (
    <div className="space-y-6 pb-20">
      <div>
        <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight flex items-center space-x-2">
          <ListMusic className="w-7 h-7 text-red-400" />
          <span>เพิ่มเพลงไทยยอดนิยม</span>
        </h1>
        <p className="text-xs sm:text-sm text-text-sub mt-1">
          ค้นเพลงไทยที่ยอดวิวสูงสุดจาก YouTube โดยเอาเฉพาะคลิปที่เจ้าของลิขสิทธิ์ลงเอง และไม่ซ้ำกับเพลงที่มีในเว็บ
          รายการนี้มีแต่แอดมินที่เห็น จนกว่าจะกดเพิ่มลงเว็บ
        </p>
      </div>

      <div className="bg-dark-surface p-5 rounded-2xl border border-dark-border space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => act(() => api.post('/admin/youtube/collect'), loadStatus)}
            disabled={busy || complete || !status.configured}
            className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-full bg-dark-card hover:bg-dark-elevated text-white border border-dark-border text-xs font-bold disabled:opacity-50"
          >
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            <span>{running ? 'กำลังค้นหา...' : status.selected > 0 ? 'ค้นหาต่อ' : 'เริ่มค้นหาเพลง'}</span>
          </button>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            disabled={busy || status.selected === 0}
            className="px-5 py-2.5 rounded-full bg-orange-500 hover:bg-orange-400 text-black text-xs font-bold disabled:opacity-50"
          >
            {importing ? 'กำลังเพิ่มเพลง...' : `เพิ่มลงเว็บ ${num(status.selected)} เพลง`}
          </button>
        </div>

        {!status.configured && (
          <p className="text-xs text-amber-400">ยังไม่ได้ตั้ง YOUTUBE_API_KEY ใน Render จึงค้นหาไม่ได้</p>
        )}
        {running && (
          <p className="text-xs text-text-sub">{status.step} กรุณาเปิดหน้านี้ค้างไว้จนกว่าจะเสร็จ</p>
        )}
        {status.error && <p className="text-xs text-amber-400">{status.error}</p>}
        {loadError && <p className="text-xs text-amber-400">{loadError}</p>}

        <p className="text-xs text-text-sub">
          {complete ? 'เพิ่มครบตามเป้าแล้ว' : `ได้ ${num(status.selected)} จากเป้า ${num(status.target - status.imported)} เพลง`} • ตัดเพลงที่มีในเว็บแล้ว {num(status.already_in_site)} •
          ตัดคลิปซ้ำ {num(status.duplicates)}
          {status.channels_waiting > 0 && ` • ยังเหลืออีก ${num(status.channels_waiting)} ช่องที่ยังไม่ได้ดู`}
          {status.imported > 0 && ` • เพิ่มลงเว็บไปแล้ว ${num(status.imported)}`}
        </p>
      </div>

      {status.channels.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-bold text-white">ช่องที่มาของเพลง ({num(status.channels.length)})</h2>
          <p className="text-xs text-text-sub">กดกากบาทเพื่อตัดทั้งช่องออก แล้วเพลงอันดับถัดไปจะเลื่อนขึ้นมาแทน</p>
          <div className="flex flex-wrap gap-2">
            {channels.map((c) => (
              <span key={c.channel_id} className="inline-flex items-center space-x-2 pl-3 pr-1.5 py-1 rounded-full bg-dark-card border border-dark-border text-xs text-white">
                <span>{c.title} ({num(c.count)})</span>
                <button
                  type="button"
                  aria-label={`ตัดช่อง ${c.title}`}
                  disabled={busy}
                  onClick={() => act(() => api.patch(`/admin/youtube/channels/${c.channel_id}`, { excluded: true }), refresh)}
                  className="p-1 rounded-full text-text-muted hover:text-white hover:bg-dark-elevated disabled:opacity-50"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            {status.channels.length > CHANNELS_SHOWN && (
              <button
                type="button"
                onClick={() => setShowAllChannels((v) => !v)}
                className="px-3 py-1 text-xs font-bold text-orange-400 hover:underline"
              >
                {showAllChannels ? 'แสดงน้อยลง' : 'ดูทุกช่อง'}
              </button>
            )}
          </div>
        </section>
      )}

      {status.excluded_channels.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-bold text-text-sub">ช่องที่ตัดออก (กดเพื่อเอากลับ)</h2>
          <div className="flex flex-wrap gap-2">
            {status.excluded_channels.map((c) => (
              <button
                key={c.channel_id}
                type="button"
                disabled={busy}
                onClick={() => act(() => api.patch(`/admin/youtube/channels/${c.channel_id}`, { excluded: false }), refresh)}
                className="px-3 py-1 rounded-full border border-dark-border text-xs text-text-muted hover:text-white line-through"
              >
                {c.title}
              </button>
            ))}
          </div>
        </section>
      )}

      {songs.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-bold text-white">รายชื่อเพลง ({num(total)})</h2>
          <ol className="bg-dark-surface rounded-2xl border border-dark-border divide-y divide-dark-borderSubtle">
            {songs.map((s, i) => (
              <li key={s.video_id} className="flex items-center gap-3 px-4 py-2.5 text-xs">
                <span className="w-8 text-right text-text-muted flex-shrink-0">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-white truncate">{s.title}</p>
                  <p className="text-text-sub truncate">{s.artist} • {num(s.view_count)} วิวบน YouTube</p>
                </div>
                <a
                  href={`https://www.youtube.com/watch?v=${s.video_id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`เปิด ${s.title} บน YouTube`}
                  className="p-1.5 text-text-muted hover:text-white"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  aria-label={`ตัดเพลง ${s.title}`}
                  disabled={busy}
                  onClick={() => act(() => api.delete(`/admin/youtube/songs/${s.video_id}`), () => {
                    setSongs((prev) => prev.filter((x) => x.video_id !== s.video_id));
                    return loadStatus();
                  })}
                  className="p-1.5 text-text-muted hover:text-white disabled:opacity-50"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ol>
          {songs.length < total && <LoadMore loading={loadingMore} onLoadMore={loadMore} />}
        </section>
      )}

      <ConfirmModal
        isOpen={confirming}
        title="เพิ่มเพลงไทยลงเว็บ"
        message={`เพิ่ม ${num(status.selected)} เพลงลงหมวดเพลงไทย ทุกคนที่เข้าเว็บจะเห็นและฟังได้ทันที`}
        confirmText="เพิ่มลงเว็บ"
        onConfirm={importAll}
        onCancel={() => setConfirming(false)}
        isDangerous={false}
      />
    </div>
  );
}
