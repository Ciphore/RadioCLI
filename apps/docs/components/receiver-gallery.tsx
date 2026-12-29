import { useEffect, useMemo, useRef, useState } from 'react';
import {
  receiverEdition,
  receiverName,
  receiverNumber,
  receiverStyleNames,
  receiverColorBehavior,
  themeNames,
  themeAccent,
  wallClockReceiverStyles,
  type ReceiverStyle,
  type ThemeName,
} from '@/lib/receiver-meta';

function paletteLabel(id: ReceiverStyle) {
  const behavior = receiverColorBehavior[id];
  if (behavior === 'original') return 'Fixed palette — receiver colors do not change this visual';
  if (behavior === 'themed') return 'Adaptive colors — follows the selected receiver color';
  if (id === 'planetarium') return 'Fixed palette with adaptive star accents — planets keep their original colors';
  if (id === 'liftoff') return 'Fixed palette with adaptive accents — rocket and flame keep their original colors';
  return 'Fixed palette with adaptive accents — only parts of this visual follow the selected receiver color';
}
const liveLabel = (id: ReceiverStyle) => `Live scene — follows the real time of day where it is set. ${paletteLabel(id)}`;
const previewStyles = ['stormfront', 'flyover', 'fire'] satisfies ReceiverStyle[];
type Preview = {
  button: HTMLElement;
  canvas: HTMLCanvasElement;
  style: ReceiverStyle;
  elapsed: number;
  updated: number;
  lastPulse: number;
};

export function ReceiverGallery({ preview = false }: { preview?: boolean }) {
  const gridRef = useRef<HTMLDivElement>(null);
  const elapsedRef = useRef(new Map<string, number>());
  const [motion, setMotion] = useState<boolean | null>(null);
  const [reducedMotion, setReducedMotion] = useState(true);
  const [theme, setTheme] = useState<ThemeName>('violet');
  const [query, setQuery] = useState('');
  const playing = motion ?? !reducedMotion;
  const search = query.trim().toLowerCase();
  const matches = useMemo(() => search
    ? receiverStyleNames.filter(id => /^#?\d+$/.test(search) ? receiverNumber(id) === Number(search.replace(/^#/, '')) : id.includes(search) || receiverName(id).toLowerCase().includes(search) || receiverEdition(id).toLowerCase().includes(search))
    : receiverStyleNames, [search]);
  const displayedStyles = preview ? previewStyles : matches;

  useEffect(() => {
    if (preview) return;
    try {
      const saved = localStorage.getItem('radiocli.receiver-color');
      if (themeNames.some(name => name === saved)) setTheme(saved as ThemeName);
    } catch { /* Storage is optional. */ }
  }, [preview]);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(preference.matches);
    update();
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const previews: Preview[] = Array.from(grid.querySelectorAll<HTMLElement>('.rc-receiver')).map(button => ({
      button,
      canvas: button.querySelector('canvas')!,
      style: button.dataset.style as ReceiverStyle,
      elapsed: elapsedRef.current.get(button.dataset.style!) ?? 1_600,
      updated: performance.now(),
      lastPulse: -1,
    }));
    const visible = new Set<Element>();
    let hovered: HTMLElement | null = null;
    let focused = previews.find(item => item.button === document.activeElement)?.button ?? null;
    let interaction: 'hover' | 'focus' = 'focus';
    let active: Preview[] = [];
    let disposed = false;
    let rafId = 0;
    let draw: typeof import('@/lib/receiver-worker-client').renderReceiverAsync | undefined;
    let release: typeof import('@/lib/receiver-worker-client').releaseReceiverCanvas | undefined;
    let loading = false;

    const paint = (item: Preview, force = false) => {
      // Ultra Code keeps its preview cycle. Other receivers keep advancing on their own clocks.
      const elapsed = item.style === 'ultracode' ? item.elapsed % 10_000 : item.elapsed;
      const pulse = Math.floor(elapsed / 80);
      if (!force && pulse === item.lastPulse) return;
      item.lastPulse = pulse;
      let color = theme;
      if (preview && item.style === 'flyover') color = 'violet';
      draw?.(item.canvas, item.style, pulse, color);
    };
    const tick = (now: number) => {
      rafId = 0;
      if (!active.length || disposed) return;
      for (const item of active) {
        item.elapsed += Math.min(250, Math.max(0, now - item.updated));
        item.updated = now;
        paint(item);
      }
      rafId = requestAnimationFrame(tick);
    };
    const sync = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      const now = performance.now();
      for (const item of active) item.elapsed += Math.min(250, Math.max(0, now - item.updated));
      const candidates = interaction === 'hover' ? [hovered, focused] : [focused, hovered];
      const selected = candidates.find(button => button && visible.has(button));
      active = [];
      for (const item of previews) {
        const inView = visible.has(item.button);
        const animate = Boolean(draw && playing && !document.hidden && inView && (!selected || selected === item.button));
        item.canvas.dataset.playing = String(animate);
        if (draw && inView && item.canvas.dataset.selection !== theme) {
          paint(item, true);
          item.canvas.dataset.selection = theme;
        }
        if (animate) {
          item.updated = now;
          active.push(item);
        }
      }
      if (active.length) rafId = requestAnimationFrame(tick);
      if (visible.size && !draw && !loading) {
        loading = true;
        void import('@/lib/receiver-worker-client').then(module => {
          if (disposed) return;
          draw = module.renderReceiverAsync;
          release = module.releaseReceiverCanvas;
          sync();
        });
      }
    };
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.35) visible.add(entry.target);
        else visible.delete(entry.target);
      }
      sync();
    }, { threshold: [0, 0.35] });
    for (const { button } of previews) observer.observe(button);
    const cleanups = previews.map(({ button }) => {
      const enter = (event: PointerEvent) => {
        if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
        hovered = button; interaction = 'hover'; sync();
      };
      const leave = () => { hovered = null; sync(); };
      const focus = () => { focused = button; interaction = 'focus'; sync(); };
      const blur = () => { focused = null; sync(); };
      button.addEventListener('pointerenter', enter);
      button.addEventListener('pointerleave', leave);
      button.addEventListener('focus', focus);
      button.addEventListener('blur', blur);
      return () => {
        button.removeEventListener('pointerenter', enter);
        button.removeEventListener('pointerleave', leave);
        button.removeEventListener('focus', focus);
        button.removeEventListener('blur', blur);
      };
    });
    hovered = window.matchMedia('(hover: hover)').matches
      ? previews.find(item => item.button.matches(':hover'))?.button ?? null : null;
    document.addEventListener('visibilitychange', sync);
    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      const now = performance.now();
      for (const item of active) item.elapsed += Math.min(250, Math.max(0, now - item.updated));
      for (const item of previews) {
        elapsedRef.current.set(item.style, item.elapsed);
        release?.(item.canvas);
      }
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      cleanups.forEach(cleanup => cleanup());
    };
  }, [displayedStyles, playing, theme, preview]);

  return (
    <section id="receivers" className="rc-section rc-receivers" aria-labelledby="receiver-heading">
      <div className="rc-receiver-heading">
        <div className="rc-heading">
          <h2 id="receiver-heading">{preview ? `${receiverStyleNames.length} animated receiver styles` : 'Receiver styles'}</h2>
          <p>{preview ? 'Choose from ASCII patterns, waves, cityscapes, and more.' : `In RadioCLI, type :v followed by a number and press Enter. Try :v ${receiverNumber('starfield')} for Starfield.`}</p>
        </div>
      </div>
      {!preview && <div className="rc-review-toolbar">
        <div className="rc-review-controls">
          <input className="rc-review-search" type="search" aria-label="Search receivers" placeholder="Name or number"
            value={query} onChange={event => setQuery(event.currentTarget.value)} />
          <label className="rc-review-color">
            <span className="rc-review-swatch" style={{ backgroundColor: themeAccent(theme) }} aria-hidden="true" />
            <select aria-label="Receiver color" value={theme} onChange={event => {
              const nextTheme = event.currentTarget.value as ThemeName;
              setTheme(nextTheme);
              try { localStorage.setItem('radiocli.receiver-color', nextTheme); } catch { /* Storage is optional. */ }
            }}>
              {themeNames.map(name => <option key={name} value={name}>{name.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')}</option>)}
            </select>
          </label>
          <button className="rc-review-motion" type="button" onClick={() => setMotion(!playing)}
            aria-label={playing ? 'Pause motion' : 'Play motion'} title={playing ? 'Pause motion' : 'Play motion'}>
            <svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">{playing
              ? <path d="M3 2h4v12H3zm6 0h4v12H9z" />
              : <path d="m4 2 10 6-10 6z" />}</svg>
          </button>
        </div>
        <span className="sr-only" role="status">{displayedStyles.length} receivers shown.</span>
      </div>}
      {!displayedStyles.length && <p className="rc-review-empty">
        No receivers match this search.
      </p>}
      <div className={`rc-receiver-grid${preview ? ' rc-receiver-teaser' : ''}`} ref={gridRef} data-theme={theme}>
        {displayedStyles.map(id => {
          const edition = receiverEdition(id);
          const content = <>
            <canvas className="rc-receiver-visual" width={1200} height={600} aria-hidden="true" />
            <span className="rc-receiver-caption"><span className="rc-receiver-name"><span className="rc-receiver-number">#{receiverNumber(id)}</span> {receiverName(id)}</span>
              {!preview && (wallClockReceiverStyles.has(id)
                // Live scenes carry their own mark, a clock, in place of the palette mark.
                ? <svg className="rc-receiver-palette" viewBox="0 0 16 16" role="img" aria-label={liveLabel(id)}>
                    <title>{liveLabel(id)}</title>
                    <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" /><path d="M8 4.5V8l2.5 1.5" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                : <svg className="rc-receiver-palette" viewBox="0 0 16 16" role="img" aria-label={paletteLabel(id)}>
                    <title>{paletteLabel(id)}</title>
                    {receiverColorBehavior[id] === 'original'
                      ? <><path d="M8 1.5a6.5 6.5 0 1 0 0 13h1a1.5 1.5 0 0 0 1-2.6c-.6-.6-.2-1.6.6-1.6h1.2A2.7 2.7 0 0 0 14.5 8 6.5 6.5 0 0 0 8 1.5Z" fill="none" stroke="currentColor" /><circle cx="4.5" cy="7" r="1" fill="currentColor" /><circle cx="7.5" cy="4.5" r="1" fill="currentColor" /><circle cx="11" cy="6" r="1" fill="currentColor" /></>
                      : receiverColorBehavior[id] === 'themed'
                        ? <><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" /><circle cx="8" cy="8" r="3" fill="currentColor" /></>
                        : <><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" /><path d="M8 2a6 6 0 0 1 0 12Z" fill="currentColor" /></>}
                  </svg>)}
            </span>
            {edition && <span className="rc-receiver-edition">{edition}</span>}
          </>;
          return <figure className="rc-receiver" key={id} data-style={id} tabIndex={0}
            aria-label={`#${receiverNumber(id)} ${receiverName(id)}${edition ? ', ' + edition : ''}`} title={wallClockReceiverStyles.has(id) ? liveLabel(id) : paletteLabel(id)}>
            {content}
          </figure>;
        })}
      </div>
    </section>
  );
}
