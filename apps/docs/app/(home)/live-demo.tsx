'use client';
import { useEffect, useRef, useState } from 'react';
import { version } from '@/package.json';

type Station = { name: string; url: string; meta: string };
// Curated Radio Browser results keep the demo usable before a directory search.
const presets: Station[] = [
  { name: 'SmoothJazz.com', url: 'https://smoothjazz.cdnstream1.com/2585_128.mp3', meta: 'US · MP3 · jazz' },
  { name: 'Heart 80s', url: 'https://media-ssl.musicradio.com/Heart80sMP3', meta: 'GB · MP3 · 80s' },
  { name: 'Radio Armisa', url: 'https://onair.armisa.it/listen/armisa/radio.mp3', meta: 'IT · MP3' },
  { name: 'Bollywood Gaane Purane', url: 'https://stream.zeno.fm/6n6ewddtad0uv', meta: 'IN · MP3 · Bollywood' },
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

function Display({ playing, style }: { playing: boolean; style: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current!.getContext('2d');
    if (!ctx) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    function draw(time: number) {
      const t = time / 1000;
      ctx!.clearRect(0, 0, 640, 200);
      ctx!.fillStyle = 'white';
      for (let x = 0; x < 64; x++) {
        const height = !playing
          ? 1
          : style === 0
            ? 8 + 6 * Math.sin(t * 3 + x * 0.26) * Math.sin(x * 0.17)
            : style === 1
              ? 2 + 16 * Math.abs(Math.sin(x * 0.19 + t * 2) * Math.cos(x * 0.1 - t))
              : 1;
        const start =
          style === 1 && playing
            ? 20 - height
            : 10 - height / 2 + (style === 2 && playing ? 7 * Math.sin(x * 0.2 + t * 3) : 0);
        for (let y = 0; y < height; y++) {
          ctx!.globalAlpha = playing ? 1 - (y / height) * 0.75 : 0.3;
          ctx!.fillRect(x * 10, Math.round(start + y) * 10, 9, 9);
        }
      }
      if (playing && !motion.matches) frame = requestAnimationFrame(draw);
    }
    const reset = () => {
      cancelAnimationFrame(frame);
      draw(0);
    };
    reset();
    motion.addEventListener('change', reset);
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener('change', reset);
    };
  }, [playing, style]);
  return <canvas width={640} height={200} ref={canvas} aria-hidden="true" />;
}

const tabs = ['Playing', 'Search', 'Library'];
export function LiveDemo() {
  const [tab, setTab] = useState(1);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(presets);
  const [favorites, setFavorites] = useState<Station[]>([]);
  const [note, setNote] = useState('Showing built-in stations');
  const [index, setIndex] = useState(0);
  const [station, setStation] = useState<Station>();
  const [status, setStatus] = useState('Idle');
  const [style, setStyle] = useState(0);
  const request = useRef<AbortController | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const tty = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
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
  }, [index, tab]);
  async function search(value: string) {
    const term = value.trim();
    if (!term) return;
    request.current?.abort();
    const controller = (request.current = new AbortController());
    setQuery(term);
    setNote('Searching Radio Browser…');
    const found = await directory(term, controller.signal);
    if (controller.signal.aborted) return;
    setResults(found ?? presets);
    setIndex(0);
    setNote(
      found
        ? found.length + ' stations for “' + term + '” · Radio Browser'
        : 'Directory unavailable · showing built-in stations',
    );
  }
  function changeTab(next: number) {
    setTab(next);
    setIndex(0);
    tty.current?.focus({ preventScroll: true });
  }
  function favorite(item = selected) {
    if (!item) return;
    const next = saved(item) ? favorites.filter((s) => s.url !== item.url) : [item, ...favorites];
    setFavorites(next);
    if (tab === 2) setIndex(Math.max(0, Math.min(index, next.length - 1)));
    try {
      localStorage.setItem('radiocli.demo.favorites', JSON.stringify(next));
    } catch {
      /* Session only */
    }
  }
  function play() {
    audio.current!.play().catch((error) => {
      if (error.name !== 'AbortError') setStatus('Unavailable');
    });
  }
  function tune(item: Station) {
    setStation(item);
    changeTab(0);
    setStatus('Connecting');
    audio.current!.src = item.url;
    play();
  }
  function toggle() {
    if (station) {
      if (audio.current!.error) tune(station);
      else if (audio.current!.paused) play();
      else audio.current!.pause();
    }
  }
  function key(k: string) {
    switch (k) {
      case 'ArrowRight':
      case 'ArrowLeft':
        changeTab((tab + (k === 'ArrowRight' ? 1 : 2)) % 3);
        break;
      case 'ArrowDown':
      case 'ArrowUp':
        setIndex(Math.max(0, Math.min(list.length - 1, index + (k === 'ArrowDown' ? 1 : -1))));
        break;
      case 'Enter':
        if (tab === 0) toggle();
        else if (selected) tune(selected);
        break;
      case ' ':
        toggle();
        break;
      case 'f':
        favorite();
        break;
      case 'v':
        setStyle((i) => (i + 1) % 3);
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
        onPlaying={() => setStatus('Playing')}
        onPause={({ currentTarget }) => {
          if (currentTarget.paused && currentTarget.src && !currentTarget.error && !currentTarget.ended)
            setStatus('Paused');
        }}
        onWaiting={() => setStatus('Connecting')}
        onError={() => setStatus('Unavailable')}
        onEnded={() => setStatus('Ended')}
      />
      <div
        className="tty"
        tabIndex={0}
        ref={tty}
        role="region"
        aria-label="Interactive RadioCLI web demo"
        onKeyDown={(e) => {
          if (e.ctrlKey || e.metaKey || e.altKey) return;
          if (e.target === input.current) {
            if (e.key === 'Escape' || e.key === 'ArrowDown') {
              e.preventDefault();
              tty.current?.focus();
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
              <button key={name} aria-pressed={i === tab} onClick={() => changeTab(i)}>
                {name}
              </button>
            ))}
            <span className="be">web audio</span>
          </fieldset>
          <div className="ttl">{tab === 0 ? 'Now playing' : tabs[tab]}</div>
          <div className="sub" role="status">
            {tab === 1
              ? note
              : tab === 2
                ? favorites.length + ' favorites · saved in this browser only'
                : station
                  ? status === 'Unavailable'
                    ? 'Stream unavailable. Try another station.'
                    : status
                  : 'Choose a station in Search'}
          </div>
          <div className="pane on">
            {tab === 0 ? (
              <div className="np">
                <div className="row">
                  <span className="hi">{station?.name ?? 'No station'}</span>
                  <span>{status}</span>
                </div>
                <button data-style-switch aria-label="Change display style" onClick={() => key('v')}>
                  <Display playing={status === 'Playing'} style={style} />
                </button>
                <div className="row">
                  <span>{station?.meta}</span>
                  {station && (
                    <button onClick={() => favorite()}>{saved(station) ? '★ Saved' : '☆ Favorite'}</button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {tab === 1 && (
                  <form
                    className="q"
                    onSubmit={(e) => {
                      e.preventDefault();
                      search(query);
                      tty.current?.focus();
                    }}
                  >
                    <label htmlFor="station-query">Search:</label>
                    <input
                      id="station-query"
                      ref={input}
                      value={query}
                      placeholder="Station or genre"
                      onChange={(e) => setQuery(e.target.value)}
                    />
                    {['ambient', 'lofi', 'classical', 'techno', 'news'].map((tag) => (
                      <button type="button" className="chip" key={tag} onClick={() => search(tag)}>
                        {tag}
                      </button>
                    ))}
                  </form>
                )}
                <ol className="list">
                  {list.map((item, i) => (
                    <li
                      key={item.url + i}
                      className={(index === i ? 'sel ' : '') + (station?.url === item.url ? 'cur' : '')}
                    >
                      <button className="nm" onClick={() => tune(item)}>
                        {item.name}
                      </button>
                      <span className="meta">{item.meta}</span>
                      <button
                        className="warn"
                        aria-label={'Favorite ' + item.name}
                        aria-pressed={saved(item)}
                        onClick={() => favorite(item)}
                      >
                        {saved(item) ? '★' : '☆'}
                      </button>
                    </li>
                  ))}
                  {!list.length && (
                    <li className="empty">{tab === 1 ? 'Try another search.' : 'Use ☆ to save a station.'}</li>
                  )}
                </ol>
              </>
            )}
          </div>
          <div className="touch">
            {['ArrowUp', 'ArrowDown', 'Enter', ' ', 'f', 'v'].map((k, i) => (
              <button key={k} onClick={() => key(k)}>
                {['↑', '↓', 'Tune', '⏯', '★', 'Style'][i]}
              </button>
            ))}
          </div>
          <div className="foot">
            <span className="keys">
              ↑/↓ station · Enter tune · space pause · f favorite · ←/→ tabs · v display · / search
            </span>
            <span>v{version}</span>
          </div>
        </div>
      </div>
      <p className="hint">
        Choose a station to play live audio. Searches use Radio Browser. Favorites stay in this browser.
      </p>
      {station && (
        <div className="mini">
          <span>
            {station.name} · {status}
          </span>
          <button onClick={toggle}>{['Playing', 'Connecting'].includes(status) ? 'Pause' : 'Play'}</button>
          <button
            onClick={() => {
              audio.current!.pause();
              audio.current!.removeAttribute('src');
              audio.current!.load();
              setStation(undefined);
              setStatus('Idle');
            }}
          >
            Stop
          </button>
        </div>
      )}
    </>
  );
}
