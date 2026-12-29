import { createFileRoute, Link } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { siteDescription, socialImage } from '@/lib/seo-meta';
import { receiverName, receiverStyleNames, themeNames } from '@/lib/receiver-meta';
import { ProductDemo } from '@/components/product-demo';
import { InstallCommand } from '@/components/install-command';
import { version } from '@/package.json';
import { LiveDemo } from '@/src/components/live-demo';
import { Phosphor, Question } from '@/src/components/phosphor';
import phosphorCss from '@/src/styles/phosphor.css?url';

const getHomeMeta = createServerFn({ method: 'GET' }).handler(async () => {
  const { absoluteUrl, getHomeJsonLd, serializeJsonLd } = await import('@/lib/seo');
  return {
    canonical: absoluteUrl('/'),
    socialImageUrl: absoluteUrl(socialImage.url),
    jsonLd: serializeJsonLd(getHomeJsonLd()),
  };
});

export const Route = createFileRoute('/')({
  loader: () => getHomeMeta(),
  head: ({ loaderData }) => {
    const title = 'RadioCLI — Internet radio for your terminal';
    const canonical = loaderData?.canonical ?? '/';
    const image = loaderData?.socialImageUrl ?? socialImage.url;
    return {
      meta: [
        { title },
        { name: 'description', content: siteDescription },
        { property: 'og:title', content: title },
        { property: 'og:description', content: siteDescription },
        { property: 'og:image', content: image },
        { property: 'og:type', content: 'website' },
        { property: 'og:url', content: canonical },
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:title', content: title },
        { name: 'twitter:description', content: siteDescription },
        { name: 'twitter:image', content: image },
      ],
      links: [
        { rel: 'canonical', href: canonical },
        { rel: 'stylesheet', href: phosphorCss },
        {
          rel: 'preload',
          href: '/fonts/VT323-Regular.woff2',
          as: 'font',
          type: 'font/woff2',
          crossOrigin: 'anonymous',
        },
      ],
    };
  },
  component: HomePage,
});

// Fixed sample data for the illustrative activity graph.
const levels = Array.from({ length: 364 }, (_, i) =>
  ((i * 37) % 101) / 101 < 0.25 + i / 610 ? Math.min(3, Math.floor((((i * 71) % 97) / 97) * (1 + i / 107))) : 0,
);

const demoStyles = receiverStyleNames.map((id) => ({ id, name: receiverName(id) }));

function HomePage() {
  const { jsonLd } = Route.useLoaderData();

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />

      <Phosphor>
        <main className="wrap">
          <header id="overview" className="hero">
            <p className="badge">
              <i></i>v{version} · free &amp; open source · MIT
            </p>
            <h1>
              The world’s radio.
              <br />
              <span>At your command.</span>
            </h1>
            <p className="lede">
              RadioCLI is an open-source internet radio player with a full-screen terminal interface and a
              scriptable CLI. Discover and stream stations from around the world without leaving your terminal. No
              account. No cloud library.
            </p>
            <div className="cta">
              <InstallCommand inline command="npm install -g @ciphore/radiocli" />
              <a className="ghost" href="https://github.com/Ciphore/RadioCLI">
                Star on GitHub ↗
              </a>
            </div>
            <LiveDemo styles={demoStyles} />
            <div className="strip">
              <div>
                <b>{receiverStyleNames.length}</b>
                <span>receiver styles</span>
              </div>
              <div>
                <b>{themeNames.length}</b>
                <span>color themes</span>
              </div>
              <div>
                <b>0</b>
                <span>accounts, sign-ins, or cloud libraries</span>
              </div>
              <div>
                <b>3</b>
                <span>layouts: full, compact, micro</span>
              </div>
            </div>
          </header>
          <section id="install">
            <h2 className="rule">Quick start</h2>
            <p className="sub">
              Choose an install method. Setup shows a plan before it installs any playback tools.{' '}
              <Link to="/docs/$" params={{ _splat: 'getting-started/install' }}>Installation guide →</Link>
            </p>
            <div className="g3">
              <fieldset>
                <legend>npm · Node.js 22+</legend>
                <InstallCommand command={'npm install -g @ciphore/radiocli\nradiocli setup\nradiocli'} />
              </fieldset>
              <fieldset>
                <legend>Homebrew · macOS</legend>
                <InstallCommand command={'brew install ciphore/tap/radiocli\nradiocli'} />
                <p className="dim" style={{ margin: '.7rem 0 0' }}>
                  Also installs Node.js, mpv, and FFmpeg.
                </p>
              </fieldset>
              <fieldset>
                <legend>Just try it</legend>
                <InstallCommand command={'npx @ciphore/radiocli'} />
                <p className="dim" style={{ margin: '.7rem 0 0' }}>
                  Try it with Node.js 22+ and an audio player.
                </p>
              </fieldset>
            </div>
            <fieldset>
              <legend>First minute</legend>
              <dl className="keysg">
                <dt>
                  <kbd>←</kbd> <kbd>→</kbd>
                </dt>
                <dd>Switch screens</dd>
                <dt>
                  <kbd>f</kbd>
                </dt>
                <dd>Toggle a favorite</dd>
                <dt>
                  <kbd>↑</kbd> <kbd>↓</kbd> <kbd>Enter</kbd>
                </dt>
                <dd>Select and tune a station</dd>
                <dt>
                  <kbd>v</kbd> / <kbd>t</kbd>
                </dt>
                <dd>Receiver style / color theme</dd>
                <dt>
                  <kbd>space</kbd>
                </dt>
                <dd>Pause or resume</dd>
                <dt>
                  <kbd>?</kbd> / <kbd>q</kbd>
                </dt>
                <dd>Show shortcuts / quit</dd>
              </dl>
            </fieldset>
          </section>

          <section id="explore">
            <div className="rule">Explore world</div>
            <div className="feat">
              <div>
                <h2 className="big">Spin the globe from your keyboard</h2>
                <p>
                  A braille world map sits next to the station list. Move one scan cursor and the list reloads
                  around that coordinate, sorted by real distance.
                </p>
                <ul>
                  <li>
                    <kbd>WASD</kbd> to nudge, <kbd>Shift</kbd>+<kbd>WASD</kbd> to jump, or click the map
                  </li>
                  <li>Stations sorted by distance</li>
                  <li>Cached station atlas keeps working during directory outages</li>
                  <li>Nearby tab lists stations around your approximate location</li>
                </ul>
                <Link to="/docs/$" params={{ _splat: 'getting-started/tui-controls' }}>Explore controls →</Link>
              </div>
              <ProductDemo
                poster="/demo/web/radiocli-explore-map.webp"
                src="/demo/radiocli-explore-map.webm"
                label="Exploring the RadioCLI world map"
              />
            </div>
          </section>

          <section id="search">
            <div className="rule">Search</div>
            <div className="feat flip">
              <div>
                <h2 className="big">Find any station in seconds</h2>
                <p>
                  Search by station name or genre, then narrow by country, language, codec, and bitrate. Browse
                  whole country lists when you just want to wander.
                </p>
                <div className="term">
                  <span className="p">$ </span>radiocli search ambient --codec MP3 --min-bitrate 128{'\n'}
                  <span className="p">$ </span>radiocli play --country JP
                </div>
                <p style={{ marginTop: '1rem' }}>
                  <Link to="/docs/$" params={{ _splat: 'getting-started/cli' }}>Search commands →</Link>
                </p>
              </div>
              <ProductDemo
                poster="/demo/web/radiocli-search.webp"
                src="/demo/radiocli-search.webm"
                label="Searching for radio stations"
              />
            </div>
          </section>

          <section id="library">
            <div className="rule">Library</div>
            <div className="feat">
              <div>
                <h2 className="big">Your stations stay yours</h2>
                <p>Favorites, recent stations, and imported streams in one place on your machine.</p>
                <ul>
                  <li>Add any direct HTTP(S) stream URL with ICY metadata lookup</li>
                  <li>Import M3U, PLS, or XSPF; export an M3U library</li>
                  <li>
                    Track history and named presets: <code>radiocli play work</code>
                  </li>
                  <li>JSON backup and restore</li>
                </ul>
                <Link to="/docs/$" params={{ _splat: 'privacy-security' }}>Privacy &amp; storage →</Link>
              </div>
              <ProductDemo
                poster="/demo/web/radiocli-library.webp"
                src="/demo/radiocli-library.webm"
                label="RadioCLI favorites and recent stations"
              />
            </div>
          </section>

          <section id="stats">
            <div className="rule">Listening stats</div>
            <p className="sub">Local listening history · never leaves this machine</p>
            <div className="feat flip">
              <div>
                <h2 className="big">A year of listening, in squares</h2>
                <p>
                  A 52-week activity graph, listening time, session counts, active days, streaks, and your
                  most-listened station — recorded across both TUI and CLI sessions.
                </p>
                <div className="heat" aria-hidden="true">
                  {levels.map((level, i) => (
                    <i key={i} data-l={level} />
                  ))}
                </div>
                <p className="dim">Less ░▒▓█ More · illustrative</p>
              </div>
              <ProductDemo
                poster="/demo/web/radiocli-stats-green.webp"
                src="/demo/radiocli-stats-colors.webm"
                label="RadioCLI listening activity and stats"
              />
            </div>
          </section>

          <section id="receivers">
            <div className="rule">Receivers</div>
            <div className="feat">
              <div>
                <h2 className="big">{receiverStyleNames.length} displays. One receiver.</h2>
                <p>
                  Braille animation, ASCII geometry, waves, fire, cityscapes, a spinning donut. Switch styles and{' '}
                  {themeNames.length} color themes without interrupting playback.
                </p>
                <p>
                  Receivers only move when audio is actually playing. Paused, loading, or broken streams show a
                  flat zero-signal frame.
                </p>
                <ul>
                  <li>Full, compact, and micro layouts follow your window size</li>
                  <li>
                    Reduced motion, screen-reader output, <code>NO_COLOR</code>, ASCII-only
                  </li>
                  <li>Keyboard, mouse, and trackpad</li>
                </ul>
                <Link to="/receivers">Try all {receiverStyleNames.length} receiver styles →</Link>
              </div>
              <ProductDemo
                poster="/demo/web/radiocli-fullscreen.webp"
                src="/demo/radiocli-now-playing.webm"
                label="RadioCLI cycling through receiver styles"
              />
            </div>
          </section>

          <section id="alarms">
            <div className="rule">
              Alarms <span className="warn">(beta)</span>
            </div>
            <div className="feat flip">
              <div>
                <h2 className="big">Wake up to your favorite station</h2>
                <p>
                  One-time or recurring schedules with timezones, independent volume, fade-in, fallback stations,
                  snooze, and auto-stop. Native OS scheduling means the terminal doesn’t have to stay open.
                </p>
                <ul>
                  <li>launchd · Task Scheduler · systemd user timers</li>
                  <li>“Verify alarm setup” rehearses the whole path</li>
                  <li>Sleep timer for the other end of the day</li>
                </ul>
                <p className="warn">Beta: keep a second alarm for anything critical.</p>
                <Link to="/docs/$" params={{ _splat: 'alarms' }}>Alarm guide →</Link>
              </div>
              <ProductDemo
                poster="/demo/web/radiocli-alarm-editor.webp"
                src="/demo/radiocli-alarm-editor.webm"
                label="RadioCLI alarm editor"
              />
            </div>
          </section>

          <section id="agent">
            <div className="rule">Agent control</div>
            <div className="feat">
              <div>
                <h2 className="big">“Play something with birds.”</h2>
                <p>
                  An optional Model Context Protocol server gives your coding assistant typed tools for discovery,
                  playback, favorites, stats, alarms, AirPlay, and appearance.
                </p>
                <InstallCommand command={'radiocli setup --mcp'} />
                <ul>
                  <li>Opt-in, local, stdio transport</li>
                  <li>
                    Agents can only play library stations or RadioCLI’s own search results — no arbitrary URLs
                  </li>
                  <li>
                    <code>radiocli agent</code> offers the same controls without MCP
                  </li>
                </ul>
                <Link to="/docs/$" params={{ _splat: 'getting-started/cli' }}>MCP setup →</Link>
              </div>
              <ProductDemo
                height={836}
                poster="/demo/web/radiocli-codex-birdsong.webp"
                preferredSrc="/demo/web/radiocli-codex-birdsong.webm"
                src="/demo/radiocli-codex-birdsong.mp4"
                label="An AI assistant finding and playing a birdsong station through RadioCLI"
              />
            </div>
          </section>

          <section id="cli">
            <div className="rule">Shell commands</div>
            <p className="sub">
              Background playback that returns your prompt. Same library, metadata, and history as the TUI.
            </p>
            <div className="g2">
              <fieldset>
                <legend>Everyday listening</legend>
                <div className="term" style={{ margin: '0' }}>
                  <span className="p">$ </span>radiocli play jazz{'\n'}
                  <span className="hi">▶ Playing</span> <span className="c">· 1 of 20 matches · next to skip</span>
                  {'\n'}
                  <span className="p">$ </span>radiocli now{'\n'}
                  <span className="c">station track volume output</span>
                  {'\n'}
                  <span className="p">$ </span>radiocli volume 40{'\n'}
                  <span className="p">$ </span>radiocli favorite{'\n'}
                  <span className="warn">★ Saved</span>
                  {'\n'}
                  <span className="p">$ </span>radiocli stop<span className="cursor"></span>
                </div>
              </fieldset>
              <fieldset>
                <legend>Built for scripts</legend>
                <table>
                  <tbody>
                    <tr>
                      <td>
                        <code>--json</code>
                      </td>
                      <td>One structured result, no decoration</td>
                    </tr>
                    <tr>
                      <td>
                        <code>--plain</code>
                      </td>
                      <td>Tab-separated output</td>
                    </tr>
                    <tr>
                      <td>
                        <code>--pick</code>
                      </td>
                      <td>Numbered chooser for results</td>
                    </tr>
                    <tr>
                      <td>
                        <code>now --watch</code>
                      </td>
                      <td>Live track line in your prompt</td>
                    </tr>
                    <tr>
                      <td>
                        <code>preset save work</code>
                      </td>
                      <td>Short names for stations</td>
                    </tr>
                    <tr>
                      <td>
                        <code>doctor</code>
                      </td>
                      <td>Check players and capabilities</td>
                    </tr>
                    <tr>
                      <td>
                        <code>update --install</code>
                      </td>
                      <td>Upgrade in place</td>
                    </tr>
                  </tbody>
                </table>
                <p className="dim" style={{ margin: '.8rem 0 0' }}>
                  Shell completion included. Transcript is illustrative.{' '}
                  <Link to="/docs/$" params={{ _splat: 'getting-started/cli' }}>Full CLI reference →</Link>
                </p>
              </fieldset>
            </div>
            <div className="g3">
              <fieldset>
                <legend>Playback</legend>
                <p style={{ margin: '0' }}>
                  Pause, volume, mute, and live track metadata through <code>mpv</code>, with media keys and a
                  sleep timer. <code>ffplay</code> and VLC as fallbacks.
                </p>
              </fieldset>
              <fieldset>
                <legend>Stream recovery</legend>
                <p style={{ margin: '0' }}>
                  Directory mirrors, broken-stream skipping, cached lists, offline browsing, and a low-bandwidth
                  mode.
                </p>
              </fieldset>
              <fieldset>
                <legend>
                  AirPlay <span className="warn">(experimental)</span>
                </legend>
                <p style={{ margin: '0' }}>
                  Discover network receivers and switch audio output from the TUI, passcodes included.
                </p>
              </fieldset>
            </div>
          </section>

          <section id="platforms">
            <div className="rule">Platforms</div>
            <fieldset>
              <legend>radiocli doctor</legend>
              <table className="stack">
                <tbody>
                  <tr>
                    <th>System</th>
                    <th>Coverage</th>
                    <th>Tier</th>
                  </tr>
                  <tr>
                    <td>macOS · arm64 &amp; Intel</td>
                    <td>Node 22 &amp; 24, packed install, native mpv playback</td>
                    <td className="hi">First-class</td>
                  </tr>
                  <tr>
                    <td>Ubuntu Linux · x64 &amp; arm64</td>
                    <td>Node 22 &amp; 24, packed install, native mpv playback</td>
                    <td className="hi">First-class</td>
                  </tr>
                  <tr>
                    <td>Windows · x64 &amp; arm64</td>
                    <td>Node 22 &amp; 24, named-pipe playback, PowerShell</td>
                    <td className="hi">First-class*</td>
                  </tr>
                  <tr>
                    <td>FreeBSD · OpenBSD · NetBSD</td>
                    <td>Core package route in full guests</td>
                    <td>Supported</td>
                  </tr>
                  <tr>
                    <td>Alpine · WSL · Termux · others</td>
                    <td>Detection paths only</td>
                    <td className="warn">Experimental</td>
                  </tr>
                </tbody>
              </table>
              <p className="dim" style={{ margin: '.8rem 0 0' }}>
                * For the tested CI environments. <Link to="/docs/$" params={{ _splat: 'platforms' }}>Full platform matrix →</Link>
              </p>
            </fieldset>
          </section>

          <section id="faq">
            <h2 className="rule">FAQ</h2>
            <fieldset>
              <legend>radiocli help --all</legend>
              <Question title="What is RadioCLI?">
                RadioCLI is a free, open-source internet radio player that runs in your terminal. It has a
                full-screen terminal interface (TUI) for browsing and listening, and a scriptable command line for
                starting, pausing, and switching stations from your shell.
              </Question>
              <Question title="How do I install RadioCLI?">
                With Node.js 22 or newer: <code>npm install -g @ciphore/radiocli</code>, then{' '}
                <code>radiocli setup</code>. On macOS, <code>brew install ciphore/tap/radiocli</code> also installs
                Node.js, mpv, and FFmpeg. To try it without installing, run <code>npx @ciphore/radiocli</code>.
              </Question>
              <Question title="Do I need an account or subscription?">
                No. There is no account, no sign-in, and no cloud library. Favorites, recent stations, settings,
                track history, and listening stats are stored on your machine, with JSON backup and restore.
              </Question>
              <Question title="Which operating systems are supported?">
                macOS (Apple silicon and Intel), Ubuntu Linux (x64 and arm64), and Windows (x64 and arm64) are
                tested in CI on Node.js 22 and 24. FreeBSD, OpenBSD, and NetBSD are supported for the core package
                route. Other platforms such as Alpine, WSL, and Termux are experimental.
              </Question>
              <Question title="What do I need for audio playback?">
                RadioCLI plays streams through <code>mpv</code>, which provides pause, volume, mute, media keys,
                and live track metadata. <code>ffplay</code> and VLC work as playback-only fallbacks.{' '}
                <code>radiocli setup</code> shows a plan and helps install the tools for your system.{' '}
                <code>radiocli doctor</code> checks what is available.
              </Question>
              <Question title="Where do the stations come from?">
                Station discovery uses the public Radio Browser directory, with cached results that stay available
                during provider outages. In the terminal, try <code>:search online:jazz</code> for Online Radios
                or <code>:search icecast:ambient</code> for the Xiph directory. You can also add a direct
                HTTP(S) stream URL and import M3U, PLS, or
                XSPF playlists.
              </Question>
              <Question title="Can an AI assistant control RadioCLI?">
                Yes, if you opt in. <code>radiocli setup --mcp</code> registers a local Model Context Protocol
                (MCP) server with typed tools for discovery, playback, favorites, stats, alarms, AirPlay, and
                appearance. It runs over stdio on your machine, and agents can only play stations from your library
                or from RadioCLI's own search results.
              </Question>
              <Question title="Can RadioCLI wake me up with a radio station?">
                Alarms are in beta. You can schedule one-time or recurring alarms with timezones, fade-in, fallback
                stations, snooze, and auto-stop. They register with launchd, Task Scheduler, or a systemd user
                timer, so the terminal does not need to stay open. Use a second device for anything critical.
              </Question>
              <Question title="What does RadioCLI send over the network?">
                It resolves public stream URLs and hands playback to your local player. Audio streams directly from
                the station. Nearby uses an approximate IP-based location lookup only when you open that screen,
                and you can turn it off in Settings. Explore uses only the map cursor you move.
              </Question>
              <Question title="Is RadioCLI free?">
                Yes. RadioCLI is MIT licensed and the source is on GitHub at Ciphore/RadioCLI.
              </Question>
            </fieldset>
          </section>

          <section className="end">
            <pre aria-hidden="true">{`██████╗  █████╗ ██████╗ ██╗ ██████╗  ██████╗██╗     ██╗
██╔══██╗██╔══██╗██╔══██╗██║██╔═══██╗██╔════╝██║     ██║
██████╔╝███████║██║  ██║██║██║   ██║██║     ██║     ██║
██╔══██╗██╔══██║██║  ██║██║██║   ██║██║     ██║     ██║
██║  ██║██║  ██║██████╔╝██║╚██████╔╝╚██████╗███████╗██║
╚═╝  ╚═╝╚═╝  ╚═╝╚═════╝ ╚═╝ ╚═════╝  ╚═════╝╚══════╝╚═╝`}</pre>
            <h2 className="big">Start listening.</h2>
            <div className="cta" style={{ justifyContent: 'center' }}>
              <a className="btn" href="#install">
                [ Install RadioCLI ]
              </a>
              <Link to="/docs/$" params={{ _splat: '' }}>Manual →</Link>
              <a href="https://github.com/Ciphore/RadioCLI">Star on GitHub ↗</a>
            </div>
          </section>
          <footer>
            <span>RadioCLI · free and open source · MIT license</span>
            <span>
              <Link to="/docs/$" params={{ _splat: '' }}>Manual</Link> ·{' '}
              <Link to="/docs/$" params={{ _splat: 'changelog' }}>Changelog</Link> ·{' '}
              <Link to="/docs/$" params={{ _splat: 'privacy-security' }}>Privacy</Link> ·{' '}
              <a href="https://github.com/Ciphore/RadioCLI">GitHub ↗</a>
            </span>
          </footer>
        </main>
      </Phosphor>
    </>
  );
}
