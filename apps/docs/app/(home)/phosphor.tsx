'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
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
const themes = ['green', 'amber', 'ice', 'ruby'];

export function Phosphor({ children, font }: { children: ReactNode; font: string }) {
  const [active, setActive] = useState(0);
  const [theme, setTheme] = useState(0);
  const nav = useRef<HTMLElement>(null);
  const cycle = () => setTheme((i) => (i + 1) % themes.length);
  useEffect(() => {
    const sections = tabs.map((tab) => document.getElementById(tab.toLowerCase())!);
    function update() {
      const index = sections.findLastIndex(
        (section) => section.getBoundingClientRect().top < Math.max(120, innerHeight * 0.35),
      );
      setActive(Math.max(index, 0));
    }
    update();
    window.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  useEffect(() => {
    const bar = nav.current!;
    const tab = bar.children[active] as HTMLElement;
    const left = tab.getBoundingClientRect().left - bar.getBoundingClientRect().left;
    if (left < 0 || left + tab.offsetWidth > bar.clientWidth - 36) bar.scrollLeft += left - 32;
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
      const dest =
        key === 'i'
          ? 'install'
          : key === '?'
            ? 'faq'
            : key === 'ArrowRight'
              ? tabs[active + 1]
              : key === 'ArrowLeft'
                ? tabs[active - 1]
                : null;
      if (dest) {
        e.preventDefault();
        document.getElementById(dest.toLowerCase())?.scrollIntoView();
      }
    }
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  }, [active]);
  return (
    <div className={'phosphor ' + font} data-theme={themes[theme]}>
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
            <a href="/docs">Docs</a>
          </fieldset>
        </div>
      </header>
      {children}
      <div className="bar bot">
        <div className="wrap">
          <span>
            <span className="wide">
              <kbd>←</kbd> <kbd>→</kbd> tabs ·{' '}
            </span>
            <a href="/receivers">Receivers</a> ·{' '}
            <button onClick={cycle}>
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
        <button aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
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
