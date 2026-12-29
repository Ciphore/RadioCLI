import { createContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { version } from '@/package.json';

const tabs = [
  'Overview',
  'Install',
  'Explore',
  'Search',
  'Library',
  'Stats',
  'Receivers',
  'Alarms',
  'Agent',
  'CLI',
  'Platforms',
  'FAQ',
];
const themes = ['green', 'amber', 'ice', 'ruby'] as const;
export const DemoTheme = createContext<(typeof themes)[number]>('green');

export function Phosphor({ children }: { children: ReactNode }) {
  const [active, setActive] = useState(0);
  const activeRef = useRef(0);
  activeRef.current = active;
  const [theme, setTheme] = useState(0);
  const nav = useRef<HTMLElement>(null);
  const cycle = () => setTheme((i) => (i + 1) % themes.length);
  useEffect(() => {
    const sections = tabs.map((tab) => document.getElementById(tab.toLowerCase())!);
    // Cache document positions so scrolling and Safari toolbar resizes don't
    // force layout reads or change the active tab with the viewport height.
    let offsets: number[] = [];
    let bottom = 0;
    function update() {
      const y = window.scrollY + 1;
      const index = offsets.findLastIndex((offset) => offset <= y);
      // On tall displays the final heading may never reach the header.
      setActive(y + window.innerHeight >= bottom ? tabs.length - 1 : Math.max(0, index));
    }
    function measure() {
      bottom = document.documentElement.scrollHeight;
      const margin = parseFloat(getComputedStyle(sections[0]!).scrollMarginTop);
      offsets = sections.map((section) => section.getBoundingClientRect().top + window.scrollY - margin);
      update();
    }
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    for (const section of sections) observer.observe(section);
    measure();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  useEffect(() => {
    const bar = nav.current;
    if (!bar) return;
    const tab = bar.children[active] as HTMLElement | undefined;
    if (!tab) return;
    const left = tab.getBoundingClientRect().left - bar.getBoundingClientRect().left;
    if (left < 0 || left + tab.offsetWidth > bar.clientWidth - 36) bar.scrollLeft += left - 32;
  }, [active]);
  useEffect(() => {
    function shortcuts(e: KeyboardEvent) {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.defaultPrevented ||
        (e.target as HTMLElement).closest('.tty,input,textarea,select,[contenteditable]')
      )
        return;
      const key = e.key;
      if (key === 't') cycle();
      if (key === 'v')
        document.getElementById('overview')?.querySelector<HTMLButtonElement>('[data-style-switch]')?.click();
      const current = activeRef.current;
      const dest =
        key === 'i'
          ? 'install'
          : key === '?'
            ? 'faq'
            : key === 'ArrowRight'
              ? tabs[current + 1]
              : key === 'ArrowLeft'
                ? tabs[current - 1]
                : null;
      if (dest) {
        e.preventDefault();
        const target = dest.toLowerCase();
        if (window.location.hash === '#' + target) document.getElementById(target)?.scrollIntoView();
        else window.location.hash = target;
      }
    }
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  }, []);
  return (
    <div className="phosphor" data-theme={themes[theme]}>
      <header className="bar top">
        <div className="wrap">
          <fieldset>
            <legend>RADIOCLI</legend>
            <nav ref={nav} id="tabs" aria-label="Sections">
              {tabs.map((name, i) => (
                <a key={name} href={'#' + name.toLowerCase()} aria-current={active === i ? 'location' : undefined}>
                  {name}
                </a>
              ))}
            </nav>
            <Link to="/docs/$" params={{ _splat: '' }}>Docs</Link>
          </fieldset>
        </div>
      </header>
      <DemoTheme.Provider value={themes[theme]}>{children}</DemoTheme.Provider>
      <div className="bar bot">
        <div className="wrap">
          <span>
            <span className="wide">
              <kbd>←</kbd> <kbd>→</kbd> tabs ·{' '}
            </span>
            <Link to="/receivers">Receivers</Link> ·{' '}
            <button type="button" onClick={cycle}>
              <kbd>t</kbd> theme
            </button>
            <span className="wide">
              {' '}
              ·{' '}
              <a href="#install">
                <kbd>i</kbd> install
              </a>{' '}
              ·{' '}
              <a href="#faq">
                <kbd>?</kbd> help
              </a>
            </span>
          </span>
          <span>v{version}</span>
        </div>
      </div>
    </div>
  );
}

export function Question({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="faq">
      <h3>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          <span aria-hidden="true">
            [<i />]
          </span>
          {title}
        </button>
      </h3>
      <div id={id} className="answer" inert={!open}>
        <div>
          <p>{children}</p>
        </div>
      </div>
    </div>
  );
}
