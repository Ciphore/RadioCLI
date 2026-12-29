import type { ReceiverStyle } from '@/lib/receiver-meta';
import { DemoTheme } from './phosphor';
import { useContext, useEffect, useRef, useState } from 'react';
import { version } from '@/package.json';

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width={15}
      height={15}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" />
    </svg>
  );
}

type Station = { name: string; url: string; meta: string };
// Curated Radio Browser results keep the demo usable before a directory search.
const presets: Station[] = [
  { name: 'SmoothJazz.com', url: 'https://smoothjazz.cdnstream1.com/2585_128.mp3', meta: 'US · MP3 · jazz' },
  { name: 'Heart 80s', url: 'https://media-ssl.musicradio.com/Heart80sMP3', meta: 'GB · MP3 · 80s' },
  { name: 'Radio Armisa', url: 'https://onair.armisa.it/listen/armisa/radio.mp3', meta: 'IT · MP3' },
  {
    name: 'Bollywood Gaane Purane',
    url: 'https://stream.zeno.fm/6n6ewddtad0uv',
    meta: 'IN · MP3 · Bollywood',
  },
  { name: 'SWR3', url: 'https://liveradio.swr.de/sw282p3/swr3/play.mp3', meta: 'DE · MP3' },
  { name: 'Intense Radio', url: 'https://secure.live-streams.nl/main', meta: 'NL · MP3 · dance' },
  { name: 'TMM 1', url: 'https://listen-msmn.sharp-stream.com/nme1.mp3', meta: 'GB · MP3' },
  { name: 'Dance Wave!', url: 'https://dancewave.online/dance.mp3', meta: 'MP3 · dance' },
];

type Result = {
  name: string;
  url_resolved: string;
  countrycode: string;
  codec: string;
  bitrate: number;
  tags: string;
};
async function directory(query: string, signal: AbortSignal) {
  for (const host of ['de1', 'de2', 'fi1']) {
    try {
      for (const field of ['tag', 'name']) {
        const params = new URLSearchParams({
          [field]: query,
          hidebroken: 'true',
          is_https: 'true',
          order: 'votes',
          reverse: 'true',
          limit: '30',
        });
        const response = await fetch(
          'https://' + host + '.api.radio-browser.info/json/stations/search?' + params,
          { signal: AbortSignal.any([signal, AbortSignal.timeout(4500)]) },
        );
        if (!response.ok) break;
        const results: Result[] = await response.json();
        const stations = results
          .filter((s) => s.name.trim() && /^https:\/\//i.test(s.url_resolved))
          .map((s) => ({
            name: s.name.trim(),
            url: s.url_resolved,
            meta: [s.countrycode, s.codec, s.bitrate, s.tags].join(' '),
          }));
        if (stations.length || field === 'name') return stations;
      }
    } catch {
      if (signal.aborted) return;
    }
  }
}

function Display({ playing, style }: { playing: boolean; style: ReceiverStyle }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const theme = useContext(DemoTheme);
  useEffect(() => {
    const element = canvas.current!;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    let disposed = false;
    let rafId = 0;
    let lastTime = 0;
    let acc = 0;
    let draw: typeof import('@/lib/receiver-canvas').drawReceiver | undefined;
    // Show a developed frame even before tuning or with reduced motion.
    let pulse = 48;
    const paint = () => draw?.(element, style, pulse, theme);
    const loop = (now: number) => {
      rafId = 0;
      if (!visible || document.hidden || !draw || !playing || motion.matches || disposed) return;
      acc += Math.min(250, Math.max(0, now - lastTime));
      lastTime = now;
      if (acc >= 80) {
        pulse += Math.floor(acc / 80);
        acc %= 80;
        paint();
      }
      rafId = requestAnimationFrame(loop);
    };
    const sync = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (!visible || document.hidden || !draw) return;
      paint();
      if (playing && !motion.matches) {
        lastTime = performance.now();
        acc = 0;
        rafId = requestAnimationFrame(loop);
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      sync();
    });
    observer.observe(element);
    const resize = new ResizeObserver(sync);
    resize.observe(element);
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    void import('@/lib/receiver-canvas').then((module) => {
      if (disposed) return;
      draw = module.drawReceiver;
      sync();
    });
    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      resize.disconnect();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [playing, style, theme]);
  return <canvas width={600} height={300} ref={canvas} aria-hidden="true" />;
}

const tabs = ['Playing', 'Search', 'Library'];
export function LiveDemo({ styles }: { styles: { id: ReceiverStyle; name: string }[] }) {
  const [tab, setTab] = useState(1);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(presets);
  const [favorites, setFavorites] = useState<Station[]>([]);
  const [note, setNote] = useState('Showing built-in stations');
  const [resultIndex, setResultIndex] = useState(0);
  const [favoriteIndex, setFavoriteIndex] = useState(0);
  const [origin, setOrigin] = useState(1);
  const index = tab === 2 ? favoriteIndex : resultIndex;
  const setIndex = tab === 2 ? setFavoriteIndex : setResultIndex;
  const attempt = useRef(0);
  const [station, setStation] = useState<Station>();
  const [status, setStatus] = useState('Idle');
  const [style, setStyle] = useState(() =>
    Math.max(
      0,
      styles.findIndex((s) => s.id === 'alpine'),
    ),
  );
  const cycleStyle = (step: number) => setStyle((i) => (i + step + styles.length) % styles.length);
  const request = useRef<AbortController | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const [showMini, setShowMini] = useState(false);
  const controls = useRef<HTMLDivElement>(null);
  const tty = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setShowMini(!entry?.isIntersecting), {
      rootMargin: '-80px 0px -60px',
    });
    observer.observe(controls.current!);
    return () => observer.disconnect();
  }, []);
  const list = tab === 1 ? results : favorites;
  const selected = tab === 0 ? station : list[index];
  const saved = (item: Station) => favorites.some((s) => s.url === item.url);
  useEffect(() => {
    const player = audio.current!;
    try {
      const stored = JSON.parse(localStorage.getItem('radiocli.demo.favorites') || '[]');
      if (Array.isArray(stored))
        setFavorites(
          stored.filter(
            (s) => typeof s?.name === 'string' && typeof s.meta === 'string' && /^https:\/\//i.test(s.url),
          ),
        );
    } catch {
      /* Optional storage */
    }
    return () => {
      attempt.current++;
      request.current?.abort();
      player.pause();
      player.removeAttribute('src');
      player.load();
    };
  }, []);
  useEffect(() => {
    const row = tty.current?.querySelector<HTMLElement>('.sel');
    if (!row) return;
    const box = row.parentElement!;
    const delta = row.getBoundingClientRect().top - box.getBoundingClientRect().top;
    if (delta < 0) box.scrollTop += delta;
    else if (delta + row.offsetHeight > box.clientHeight)
      box.scrollTop += delta + row.offsetHeight - box.clientHeight;
  }, [index, tab, list]);
  async function search(value: string) {
    const term = value.trim();
    request.current?.abort();
    if (!term) {
      setResults(presets);
      setResultIndex(0);
      setNote('Showing built-in stations');
      return;
    }
    const controller = (request.current = new AbortController());
    setQuery(term);
    setNote('Searching Radio Browser…');
    const found = await directory(term, controller.signal);
    if (controller.signal.aborted) return;
    setResults(found ?? presets);
    setResultIndex(0);
    setNote(
      found
        ? found.length + ' stations for “' + term + '” · Radio Browser'
        : 'Directory unavailable · showing built-in stations',
    );
  }
  function changeTab(next: number) {
    setTab(next);
    tty.current?.focus({ preventScroll: true });
  }
  function favorite(item = selected) {
    if (!item) return;
    const next = saved(item) ? favorites.filter((s) => s.url !== item.url) : [item, ...favorites];
    setFavorites(next);
    const previous = favorites[favoriteIndex];
    const preserved = next.findIndex((s) => s.url === previous?.url);
    setFavoriteIndex(preserved >= 0 ? preserved : Math.max(0, Math.min(favoriteIndex, next.length - 1)));
    try {
      localStorage.setItem('radiocli.demo.favorites', JSON.stringify(next));
    } catch {
      /* Session only */
    }
  }
  function play() {
    const id = ++attempt.current;
    setStatus('Connecting');
    audio.current!.play().catch(() => {
      if (attempt.current === id) setStatus('Unavailable');
    });
  }
  function tune(item: Station, position: number) {
    setIndex(position);
    setOrigin(tab);
    changeTab(0);
    if (station?.url === item.url && status === 'Playing') return;
    setStation(item);
    audio.current!.src = item.url;
    play();
  }
  const playLabel = ['Playing', 'Connecting'].includes(status) ? 'Pause' : 'Play';
  function toggle() {
    const player = audio.current!;
    if (!station) {
      if (selected) tune(selected, index);
      else key('/');
      return;
    }
    if (player.error || player.ended || status === 'Unavailable' || status === 'Ended') {
      player.src = station.url;
      play();
    } else if (player.paused) play();
    else {
      attempt.current++;
      player.pause();
      setStatus('Paused');
    }
  }
  function stop() {
    attempt.current++;
    const player = audio.current!;
    player.pause();
    player.removeAttribute('src');
    player.load();
    setStation(undefined);
    setStatus('Idle');
    if (tab === 0) changeTab(origin);
  }
  function key(k: string) {
    switch (k) {
      case 'Escape':
        if (tab !== 0) return false;
        changeTab(origin);
        break;
      case 'ArrowRight':
      case 'ArrowLeft':
        changeTab((tab + (k === 'ArrowRight' ? 1 : 2)) % 3);
        break;
      case 'ArrowDown':
      case 'ArrowUp':
        if (tab === 0) break;
        tty.current?.focus({ preventScroll: true });
        setIndex(Math.max(0, Math.min(list.length - 1, index + (k === 'ArrowDown' ? 1 : -1))));
        break;
      case 'Enter':
        if (tab === 0) toggle();
        else if (selected) tune(selected, index);
        break;
      case ' ':
        toggle();
        break;
      case 'f':
        favorite();
        break;
      case 'v':
        cycleStyle(1);
        break;
      case '/':
        changeTab(1);
        requestAnimationFrame(() => input.current?.select());
        break;
      default:
        return false;
    }
    return true;
  }
  return (
    <>
      <audio
        ref={audio}
        preload="none"
        onPlaying={({ currentTarget }) => !currentTarget.paused && setStatus('Playing')}
        onPause={({ currentTarget }) => {
          if (currentTarget.paused && currentTarget.src && !currentTarget.error && !currentTarget.ended)
            setStatus('Paused');
        }}
        onWaiting={({ currentTarget }) => !currentTarget.paused && setStatus('Connecting')}
        onError={({ currentTarget }) =>
          currentTarget.hasAttribute('src') && currentTarget.error && setStatus('Unavailable')
        }
        onEnded={({ currentTarget }) => currentTarget.ended && setStatus('Ended')}
      />
      <div
        className="tty"
        tabIndex={0}
        ref={tty}
        role="region"
        aria-label="Interactive RadioCLI web demo"
        onKeyDown={(e) => {
          if (e.ctrlKey || e.metaKey || e.altKey) return;
          if (e.target instanceof HTMLSelectElement) return;
          if (e.target === input.current) {
            if (e.key === 'Escape' || e.key === 'ArrowDown') {
              e.preventDefault();
              tty.current?.focus({ preventScroll: true });
            }
            return;
          }
          if (e.target instanceof HTMLButtonElement && ['Enter', ' '].includes(e.key)) return;
          if (key(e.key)) e.preventDefault();
        }}
      >
        <div className="chrome">
          <i />
          <i />
          <i />
          <span>radiocli — web demo</span>
        </div>
        <div className="scr">
          <fieldset className="tabs">
            <legend>RADIOCLI</legend>
            {tabs.map((name, i) => (
              <button type="button" key={name} aria-pressed={i === tab} onClick={() => changeTab(i)}>
                {name}
              </button>
            ))}
            <span className="be">web audio</span>
          </fieldset>
          <div className="workspace">
            {tab !== 0 && (
              <div className="browser">
                {tab === 1 && (
                  <form
                    className="q"
                    onSubmit={(e) => {
                      e.preventDefault();
                      search(query);
                      tty.current?.focus({ preventScroll: true });
                    }}
                  >
                    <div className="prompt">
                      <span aria-hidden="true">›</span>
                      <input
                        aria-label="Search stations or genres"
                        ref={input}
                        value={query}
                        placeholder="Station or genre"
                        onChange={(e) => setQuery(e.target.value)}
                      />
                      <button type="submit" aria-label="Search directory">Search</button>
                    </div>
                    <div className="genres">
                      {['ambient', 'lofi', 'classical', 'techno', 'news'].map((tag) => (
                        <button type="button" key={tag} onClick={() => search(tag)}>
                          {tag}
                        </button>
                      ))}
                    </div>
                  </form>
                )}
                <div className="summary" role="status">
                  {tab === 1 ? note : favorites.length + ' favorites · saved in this browser'}
                </div>
                <ol className="list">
                  {list.map((item, i) => (
                    <li key={item.url + i} className={index === i ? 'sel' : ''}>
                      <button type="button" className="nm" onClick={() => tune(item, i)}>
                        <span>
                          {station?.url === item.url ? '♪ ' : ''}
                          {item.name}
                        </span>
                        <span className="full-meta">{item.meta}</span>
                        <span className="compact-meta">{item.meta.split(' ')[0]}</span>
                      </button>
                      <button
                        type="button"
                        className="star"
                        aria-label={'Favorite ' + item.name}
                        aria-pressed={saved(item)}
                        onClick={() => favorite(item)}
                      >
                        <StarIcon filled={saved(item)} />
                      </button>
                    </li>
                  ))}
                  {!list.length && (
                    <li className="empty">
                      {tab === 1 ? 'Try another search.' : 'Use ☆ to save a station.'}
                    </li>
                  )}
                </ol>
              </div>
            )}
            <div className="receiver">
              <div className="readout">
                <span>{station?.name ?? selected?.name ?? 'No station'}</span>
                <span role="status">{station ? status : 'Preview'}</span>
              </div>
              {tab === 0 && station && <div className="summary">{station.meta}</div>}
              <button
                type="button"
                className="screen"
                data-style-switch
                aria-label="Change display style"
                onClick={() => key('v')}
              >
                <Display playing={status === 'Playing'} style={styles[style]!.id} />
              </button>
              <div className="dial">
                <button type="button" aria-label="Previous display style" onClick={() => cycleStyle(-1)}>
                  ←
                </button>
                <select
                  aria-label="Receiver style"
                  value={style}
                  onChange={(e) => setStyle(Number(e.target.value))}
                >
                  {styles.map(({ id, name }, i) => (
                    <option key={id} value={i}>
                      {name}
                    </option>
                  ))}
                </select>
                <button type="button" aria-label="Next display style" onClick={() => cycleStyle(1)}>
                  →
                </button>
              </div>
              <div className="transport" ref={controls}>
                {tab === 0 && station && (
                  <button type="button" aria-label={'Back to ' + tabs[origin]} onClick={() => changeTab(origin)}>
                    Back<span className="destination">&nbsp;to {tabs[origin]}</span>
                  </button>
                )}
                <button type="button" className="primary" onClick={toggle}>
                  {station ? playLabel : selected ? 'Tune' : 'Find a station'}
                </button>
                {station && <button type="button" onClick={stop}>Stop</button>}
                {tab === 0 && station && (
                  <button
                    type="button"
                    className="star"
                    aria-label="Toggle favorite"
                    aria-pressed={saved(station)}
                    onClick={() => favorite(station)}
                  >
                    <StarIcon filled={saved(station)} />
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="foot">
            <span>
              ↑↓ station · Enter tune · Esc back · Space pause · f favorite · ←→ tabs · v display · / search
            </span>
            <span>v{version}</span>
          </div>
        </div>
      </div>
      <p className="hint">
        Choose a station to play live audio. Searches use Radio Browser. Favorites stay in this browser.
      </p>
      {station && showMini && (
        <div className="mini">
          <span>
            {station.name} · {status}
          </span>
          <button type="button" onClick={toggle}>{playLabel}</button>
          <button type="button" onClick={stop}>Stop</button>
        </div>
      )}
    </>
  );
}
