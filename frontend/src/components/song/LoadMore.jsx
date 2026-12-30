import React, { useEffect, useRef } from 'react';

// โหลดหน้าถัดไปเองเมื่อเลื่อนใกล้ถึงท้ายรายการ ปุ่มมีไว้กดเองหรือลองใหม่ตอนโหลดไม่สำเร็จ
export default function LoadMore({ loading = false, failed = false, label = 'โหลดเพลงเพิ่ม', onLoadMore }) {
  const ref = useRef(null);

  useEffect(() => {
    if (loading || failed || !ref.current || !('IntersectionObserver' in window)) return undefined;
    const observer = new IntersectionObserver(
      (entries) => entries.some((e) => e.isIntersecting) && onLoadMore(),
      { rootMargin: '400px' }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  });

  return (
    <div ref={ref} className="text-center pt-2">
      <button
        type="button"
        onClick={onLoadMore}
        disabled={loading}
        className="px-5 py-2 rounded-full bg-dark-card hover:bg-dark-elevated text-orange-400 border border-orange-500/30 text-xs font-bold disabled:opacity-60"
      >
        {loading ? 'กำลังโหลด...' : failed ? 'โหลดไม่สำเร็จ ลองอีกครั้ง' : label}
      </button>
    </div>
  );
}
