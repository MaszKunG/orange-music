import { useEffect, useRef } from 'react';
import { usePlayer } from '../../context/PlayerContext';

/**
 * YouTubePlayer - Small visible YouTube IFrame player above the player bar
 * Creates a YT.Player instance and registers it with PlayerContext
 * Handles onStateChange events (ENDED, BUFFERING, PLAYING, PAUSED)
 */
const YouTubePlayer = () => {
  const containerRef = useRef(null);
  const playerInstanceRef = useRef(null);
  const {
    registerYtPlayer,
    currentSong,
    isYouTubeSong,
    getYouTubeId,
    isLoop,
    isPlaying,
    nextSong,
    setIsPlaying,
    setIsBuffering,
  } = usePlayer();

  // Keep refs for callbacks so player events always access the latest functions and state
  const isLoopRef = useRef(isLoop);
  isLoopRef.current = isLoop;
  const currentSongRef = useRef(currentSong);
  currentSongRef.current = currentSong;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const nextSongRef = useRef(nextSong);
  nextSongRef.current = nextSong;

  useEffect(() => {
    let player = null;

    const createPlayer = () => {
      if (!containerRef.current || playerInstanceRef.current) return;

      player = new window.YT.Player(containerRef.current, {
        height: '200',
        width: '240',
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          playsinline: 1,
          modestbranding: 1,
          rel: 0,
          showinfo: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: (event) => {
            playerInstanceRef.current = event.target;
            registerYtPlayer(event.target);

            // If a YouTube song was chosen before player was ready
            if (currentSongRef.current && isYouTubeSong) {
              const vid = getYouTubeId(currentSongRef.current);
              if (vid && isPlayingRef.current) {
                try {
                  event.target.loadVideoById(vid);
                  event.target.playVideo();
                } catch (e) {
                  console.warn('Initial YT load error:', e);
                }
              }
            }
          },
          onStateChange: (event) => {
            const state = event.data;

            switch (state) {
              case window.YT.PlayerState.PLAYING:
                setIsPlaying(true);
                setIsBuffering(false);
                break;

              case window.YT.PlayerState.PAUSED:
                setIsPlaying(false);
                break;

              case window.YT.PlayerState.BUFFERING:
                setIsBuffering(true);
                break;

              case window.YT.PlayerState.ENDED:
                setIsBuffering(false);
                if (isLoopRef.current) {
                  event.target.seekTo(0);
                  event.target.playVideo();
                } else {
                  // เพลงจบแล้ว เลื่อนไปเพลงถัดไปในคิวทันที
                  if (typeof nextSongRef.current === 'function') {
                    nextSongRef.current();
                  }
                }
                break;

              default:
                break;
            }
          },
          onError: (event) => {
            console.error('YouTube Player Error:', event.data);
            setIsBuffering(false);
            // ถ้าเล่นเพลงนี้ไม่ได้ (เช่น ติดลิขสิทธิ์ฝังไม่ได้) ให้ข้ามไปเพลงถัดไป
            if (typeof nextSongRef.current === 'function') {
              setTimeout(() => {
                nextSongRef.current();
              }, 1500);
            }
          },
        },
      });
    };

    if (window.YT && window.YT.Player) {
      createPlayer();
    } else {
      const prevCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prevCallback === 'function') prevCallback();
        createPlayer();
      };
    }

    return () => {
      if (playerInstanceRef.current) {
        try {
          playerInstanceRef.current.destroy();
        } catch (e) {
          // ignore
        }
        playerInstanceRef.current = null;
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // กฎของ YouTube: วิดีโอที่กำลังเล่นต้องมองเห็นได้ และจอต้องไม่เล็กกว่า 200x200
  const visible = Boolean(currentSong && isYouTubeSong);

  useEffect(() => {
    document.documentElement.toggleAttribute('data-youtube-visible', visible);
    return () => document.documentElement.removeAttribute('data-youtube-visible');
  }, [visible]);

  return (
    <div
      className="fixed left-2 z-30 w-60 rounded-xl overflow-hidden bg-dark-surface border border-dark-border shadow-dialog"
      style={visible ? { bottom: '92px' } : { bottom: 0, transform: 'translateX(-200vw)' }}
      aria-hidden={!visible}
    >
      <div className="h-[200px] bg-black [&>iframe]:w-full [&>iframe]:h-full">
        <div ref={containerRef} id="yt-player-container" />
      </div>
      <p className="px-2 py-1 text-[10px] text-text-muted text-center">
        วิดีโอจาก YouTube •{' '}
        <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer" className="hover:underline">ข้อกำหนด</a>
        {' '}•{' '}
        <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="hover:underline">ความเป็นส่วนตัว</a>
      </p>
    </div>
  );
};

export default YouTubePlayer;
