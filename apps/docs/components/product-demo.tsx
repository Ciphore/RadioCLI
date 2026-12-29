import { useEffect, useRef, useState } from 'react';

function mimeTypeFor(url: string): string | undefined {
  if (url.endsWith('.webm')) return 'video/webm';
  if (url.endsWith('.mp4')) return 'video/mp4';
  return undefined;
}

export function ProductDemo({ src, preferredSrc, poster, label, width = 1280, height = 760 }: {
  src: string; preferredSrc?: string; poster: string; label: string; width?: number; height?: number;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const loadedSourcesRef = useRef(false);
  const visibleRef = useRef(false);
  const [paused, setPaused] = useState<boolean | null>(null);
  const [playing, setPlaying] = useState(false);
  const [nearViewport, setNearViewport] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video || nearViewport) return;
    const preloader = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        setNearViewport(true);
        preloader.disconnect();
      }
    }, { rootMargin: '400px 0px' });
    preloader.observe(video);
    return () => preloader.disconnect();
  }, [nearViewport]);

  useEffect(() => {
    const video = ref.current;
    if (!video || !nearViewport || !preferredSrc || loadedSourcesRef.current) return;
    loadedSourcesRef.current = true;
    if (!video.currentSrc) video.load();
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (visibleRef.current && !document.hidden && (paused === null ? !preference.matches : !paused)) {
      void video.play().catch(() => setPlaying(false));
    }
  }, [nearViewport, preferredSrc, paused]);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      if (visibleRef.current && !document.hidden && (paused === null ? !preference.matches : !paused)) {
        void video.play().catch(() => setPlaying(false));
      } else video.pause();
    };
    const observer = new IntersectionObserver(([entry]) => {
      visibleRef.current = Boolean(entry?.isIntersecting);
      if (visibleRef.current) setNearViewport(true);
      update();
    }, { threshold: 0.15 });
    observer.observe(video);
    preference.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      preference.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', update);
      video.pause();
    };
  }, [paused]);

  return (
    <figure className="rc-demo">
      <video
        ref={ref}
        src={!preferredSrc && nearViewport ? src : undefined}
        poster={nearViewport ? poster : undefined}
        width={width}
        height={height}
        style={{ aspectRatio: `${width} / ${height}`, objectFit: 'contain' }}
        muted
        loop
        playsInline
        preload="none"
        aria-label={label}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      >
        {preferredSrc && nearViewport && (
          <>
            <source src={preferredSrc} type={mimeTypeFor(preferredSrc)} />
            <source src={src} type={mimeTypeFor(src)} />
          </>
        )}
      </video>
      <button
        className="rc-demo-toggle"
        type="button"
        onClick={() => {
          setNearViewport(true);
          setPaused(playing);
        }}
        aria-label={`${playing ? 'Pause' : 'Play'} ${label}`}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          {playing
            ? <path d="M3 2h4v12H3zm6 0h4v12H9z" />
            : <path d="m4 2 10 6-10 6z" />}
        </svg>
      </button>
    </figure>
  );
}
