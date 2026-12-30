import { useState, useEffect, useRef } from 'react';
import { api } from '../services/api';

const PAGE_SIZE = 40;

// โหลดเพลง Jamendo ทีละหน้า เพราะคลังมีหลายพันเพลง
export function useJamendoTracks({ query, sort = '' }) {
  const [songs, setSongs] = useState([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'error'
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const requestRef = useRef(0); // กันผลของคำค้นเก่ามาทับคำค้นใหม่
  const offsetRef = useRef(0);
  const term = query.trim();

  const fetchPage = (offset) => {
    const params = new URLSearchParams({ limit: PAGE_SIZE, offset });
    if (term) params.append('search', term);
    if (sort) params.append('sort', sort);
    return api.get(`/jamendo/tracks?${params.toString()}`);
  };

  useEffect(() => {
    const request = ++requestRef.current;
    setStatus('loading');
    setLoadingMore(false);
    setMoreFailed(false);
    // รอให้พิมพ์จบก่อนค่อยค้น
    const timer = setTimeout(async () => {
      try {
        const res = await fetchPage(0);
        if (request !== requestRef.current) return;
        const page = res.songs || [];
        offsetRef.current = page.length;
        setSongs(page);
        setTotal(res.total ?? page.length);
        setHasMore(Boolean(res.has_more));
        setStatus('ready');
      } catch (err) {
        if (request !== requestRef.current) return;
        setSongs([]);
        setTotal(0);
        setHasMore(false);
        setStatus('error');
      }
    }, term ? 300 : 0);
    return () => clearTimeout(timer);
  }, [term, sort]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    const request = requestRef.current;
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const res = await fetchPage(offsetRef.current);
      if (request !== requestRef.current) return;
      const page = res.songs || [];
      offsetRef.current += page.length;
      // ยอดฟังเปลี่ยนระหว่างเลื่อนได้ เพลงเดิมจึงอาจโผล่ซ้ำในหน้าถัดไป
      setSongs((prev) => {
        const seen = new Set(prev.map((s) => s.id));
        return [...prev, ...page.filter((s) => !seen.has(s.id))];
      });
      setHasMore(Boolean(res.has_more));
    } catch (err) {
      if (request === requestRef.current) setMoreFailed(true);
    } finally {
      if (request === requestRef.current) setLoadingMore(false);
    }
  };

  return { songs, total, hasMore, status, loadingMore, moreFailed, loadMore };
}
