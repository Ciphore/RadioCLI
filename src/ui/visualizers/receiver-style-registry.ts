/** Canonical receiver-style metadata used by rendering, sizing, UI cycling, and migration. */
export const receiverStyleRegistry = [
  // Featured receivers
  {id: 'ultracode', maxRows: 14, minRows: 7, resetPulse: true, restartOnResume: true},
  {id: 'pulse-grid', maxRows: 12, minRows: 7},
  {id: 'hex-pulse', maxRows: 12, minRows: 7},
  {id: 'moire', maxRows: 14, minRows: 7},
  {id: 'ordered-dither', maxRows: 14, minRows: 7},
  {id: 'starfield', maxRows: 14, minRows: 7},
  {id: 'spiral-arms', maxRows: 14, minRows: 7},
  {id: 'cyclone', maxRows: 14, minRows: 7},
  {id: 'vfd-spectrum', maxRows: 14, minRows: 7},

  // Holiday editions
  {id: 'christmas-lights', maxRows: 14, minRows: 7, limitedEdition: true},
  {id: 'wreath', maxRows: 14, minRows: 7, limitedEdition: true},
  {id: 'candy-cane', maxRows: 14, minRows: 7, limitedEdition: true},
  {id: 'christmas-tree', maxRows: 14, minRows: 7, limitedEdition: true},
  {id: 'merry-christmas', maxRows: 14, minRows: 7, limitedEdition: true},
  {id: 'santa-claus', maxRows: 14, minRows: 7, limitedEdition: true},
  {id: 'santa-sleigh', maxRows: 14, minRows: 7, limitedEdition: true},
  {id: 'new-year', maxRows: 14, minRows: 7, limitedEdition: true},

  // Featured motion and light
  {id: 'eye-wall', maxRows: 14, minRows: 7},
  {id: 'gallop-fine', maxRows: 18, minRows: 7},
  {id: 'geiss-vortex', maxRows: 14, minRows: 7},
  {id: 'radial-spectrum', maxRows: 14, minRows: 7},
  {id: 'spirograph', maxRows: 14, minRows: 7},
  {id: 'lorenz-ii', maxRows: 14, minRows: 7},
  {id: 'goniometer', maxRows: 14, minRows: 7},
  {id: 'flyover', maxRows: 14, minRows: 7},
  {id: 'hologram', maxRows: 12, minRows: 7},
  {id: 'cube', maxRows: 14, minRows: 8},
  {id: 'spinning-donut', maxRows: 14, minRows: 8},
  {id: 'gem', maxRows: 14, minRows: 7},
  {id: 'twister', maxRows: 14, minRows: 7},
  {id: 'neural-net', maxRows: 14, minRows: 7},
  {id: 'contour-stack', maxRows: 14, minRows: 7},
  {id: 'silk-ii', maxRows: 14, minRows: 7},
  {id: 'nebula', maxRows: 14, minRows: 7},
  {id: 'star-nursery', maxRows: 14, minRows: 7},
  {id: 'gta-vi-sunset', maxRows: 14, minRows: 7},
  {id: 'liftoff', maxRows: 14, minRows: 8, resetPulse: true},
  {id: 'ribbon', maxRows: 12, minRows: 7},
  {id: 'newton', maxRows: 14, minRows: 7},
  {id: 'cascade', maxRows: 14, minRows: 7},
  {id: 'fire', maxRows: 14, minRows: 7},
  {id: 'fireside', maxRows: 14, minRows: 7},

  // Pop art, open skies and travel
  {id: 'pop-panels', maxRows: 14, minRows: 7},
  {id: 'pop-city', maxRows: 14, minRows: 7},
  {id: 'disco', maxRows: 14, minRows: 7},
  {id: 'planetarium', maxRows: 14, minRows: 7},
  {id: 'aurora', maxRows: 14, minRows: 7},
  {id: 'paper-lanterns', maxRows: 14, minRows: 7},
  {id: 'balloon-fiesta', maxRows: 14, minRows: 7},
  {id: 'kites', maxRows: 14, minRows: 7},
  {id: 'wind-turbines', maxRows: 14, minRows: 7},
  {id: 'train-window', maxRows: 14, minRows: 7},
  {id: 'steam-train', maxRows: 18, minRows: 7, resetPulse: true},
  {id: 'night-drive', maxRows: 14, minRows: 7},

  // Landscapes and cities
  {id: 'alpine', maxRows: 14, minRows: 7},
  {id: 'lighthouse', maxRows: 14, minRows: 7, wallClock: true},
  {id: 'stormfront', maxRows: 14, minRows: 7},
  {id: 'golden-gate-live', maxRows: 14, minRows: 7, wallClock: true},
  {id: 'pier-lights', maxRows: 14, minRows: 7, wallClock: true},
  {id: 'manhattan-harbor', maxRows: 14, minRows: 7, wallClock: true},
  {id: 'hong-kong-harbor', maxRows: 14, minRows: 7, wallClock: true},
  {id: 'sydney-harbor', maxRows: 14, minRows: 7, wallClock: true},
  {id: 'seattle-drizzle', maxRows: 14, minRows: 7, wallClock: true},
  {id: 'chicago-snow', maxRows: 14, minRows: 7, wallClock: true},
  {id: 'cairo', maxRows: 14, minRows: 7, wallClock: true},
  {id: 'kyoto-lanterns', maxRows: 14, minRows: 7},
  {id: 'istanbul-dusk', maxRows: 14, minRows: 7, wallClock: true},
  {id: 'santorini', maxRows: 14, minRows: 7, wallClock: true},
  {id: 'koi-pond', maxRows: 14, minRows: 7},
  {id: 'moon-jellies', maxRows: 14, minRows: 7},
  {id: 'boat-lake', maxRows: 18, minRows: 7},
  {id: 'sumi-ocean', maxRows: 14, minRows: 7},
  {id: 'oel-city-cruise', maxRows: 14, minRows: 7},
  {id: 'city-windows', maxRows: 14, minRows: 7},
  {id: 'tokyo-rain', maxRows: 14, minRows: 7},

  // Patterns and optical effects
  {id: 'caustics-ii', maxRows: 14, minRows: 7},
  {id: 'spectrum-fall', maxRows: 14, minRows: 7},
  {id: 'leds-ii', maxRows: 14, minRows: 7},
  {id: 'pixel-crush', maxRows: 14, minRows: 7},
  {id: 'lichtenstein', maxRows: 14, minRows: 7},
  {id: 'circuit-traces', maxRows: 14, minRows: 7},
  {id: 'matrix-ii', maxRows: 14, minRows: 7},
  {id: 'bounce', maxRows: 14, minRows: 7},
  {id: 'hive-pulse', maxRows: 14, minRows: 7},
  {id: 'halftone-wave', maxRows: 14, minRows: 7},
  {id: 'moire-ii', maxRows: 14, minRows: 7},
  {id: 'tunnel', maxRows: 14, minRows: 7},
  {id: 'flower-of-life', maxRows: 14, minRows: 7},
  {id: 'snowflake', maxRows: 14, minRows: 7},

  // Scopes and geometric curves
  {id: 'harmonograph-ii', maxRows: 14, minRows: 7},
  {id: 'lissajous', maxRows: 14, minRows: 7},
  {id: 'phase-scope', maxRows: 14, minRows: 7},
  {id: 'avs-superscope', maxRows: 14, minRows: 7},
  {id: 'torus-knot-ii', maxRows: 14, minRows: 7},
  {id: 'string-art', maxRows: 14, minRows: 7},
  {id: 'chladni', maxRows: 14, minRows: 7},

  // Wireframes and fractals
  {id: 'mesh', maxRows: 14, minRows: 7},
  {id: 'mesh-ii', maxRows: 14, minRows: 7},
  {id: 'tesseract', maxRows: 14, minRows: 7},
  {id: 'fern', maxRows: 14, minRows: 7},
  {id: 'fractal-tree', maxRows: 14, minRows: 7},
  {id: 'julia', maxRows: 14, minRows: 7},

  // Waves, folds, and vector fields
  {id: 'braille-wave-ii', maxRows: 14, minRows: 7},
  {id: 'silk', maxRows: 14, minRows: 7},
  {id: 'afterglow', maxRows: 14, minRows: 7},
  {id: 'ridgeline', maxRows: 14, minRows: 7},
  {id: 'wind-map', maxRows: 14, minRows: 7},
  {id: 'flow-field', maxRows: 14, minRows: 7},

  // Fluid light and plasma
  {id: 'pool-light', maxRows: 14, minRows: 7},
  {id: 'ripple-tank', maxRows: 14, minRows: 7},
  {id: 'crossfade', maxRows: 14, minRows: 7},
  {id: 'ambience', maxRows: 14, minRows: 7},
  {id: 'demo-plasma', maxRows: 14, minRows: 7},
  {id: 'blazing-colors', maxRows: 14, minRows: 7},
  {id: 'phosphene', maxRows: 14, minRows: 7},
  {id: 'lava-lamp', maxRows: 14, minRows: 7},

  // Meters and light bars
  {id: 'spectrogram', maxRows: 12, minRows: 7},
  {id: 'leds', maxRows: 10, minRows: 7},
  {id: 'radial-eq', maxRows: 14, minRows: 7},
  {id: 'xplod-ring', maxRows: 14, minRows: 7},
  {id: 'copper-bars', maxRows: 14, minRows: 7},
  {id: 'copper-bars-ii', maxRows: 14, minRows: 7},

  // Pixel patterns, textiles, and geometric art
  {id: 'rotozoomer', maxRows: 14, minRows: 7},
  {id: 'xor-texture', maxRows: 14, minRows: 7},
  {id: 'musical-colors', maxRows: 14, minRows: 7},
  {id: 'mondrian', maxRows: 14, minRows: 7},
  {id: 'quilt', maxRows: 14, minRows: 7},
  {id: 'tartan', maxRows: 14, minRows: 7},
  {id: 'fair-isle', maxRows: 14, minRows: 7},
  {id: 'knotwork', maxRows: 14, minRows: 7},

  // Terminal displays, maps, and test patterns
  {id: 'boot-sequence', maxRows: 14, minRows: 7},
  {id: 'progress-bars', maxRows: 14, minRows: 7},
  {id: 'shortwave', maxRows: 14, minRows: 7},
  {id: 'test-card', maxRows: 14, minRows: 7},
  {id: 'laser-show', maxRows: 14, minRows: 7},

  // Dials, clocks, and media players
  {id: 'car-tachometer', maxRows: 14, minRows: 7, resetPulse: true, restartOnResume: true},
  {id: 'tourbillon', maxRows: 14, minRows: 7},
  {id: 'odometer', maxRows: 14, minRows: 7},
  {id: 'segment-clock', maxRows: 14, minRows: 7},
  {id: 'reel-to-reel', maxRows: 14, minRows: 7},
  {id: 'turntable', maxRows: 14, minRows: 7},
  {id: 'compact-disc', maxRows: 14, minRows: 7},

  // Mechanical toys and simulations
  {id: 'newtons-cradle', maxRows: 14, minRows: 7},
  {id: 'galton-board', maxRows: 14, minRows: 7},
  {id: 'sand', maxRows: 14, minRows: 7},
  {id: 'abacus', maxRows: 14, minRows: 7},
  {id: 'dominoes', maxRows: 14, minRows: 7},

  // Toys, cartoons, and pop art
  {id: 'bubble-wrap', maxRows: 14, minRows: 7},
  {id: 'maze-3d', maxRows: 14, minRows: 7},
  {id: 'lcd-pet', maxRows: 14, minRows: 7},
  {id: 'boing-ball', maxRows: 14, minRows: 7},
  {id: 'haring', maxRows: 14, minRows: 7},
  {id: 'oel-dancers', maxRows: 14, minRows: 7},

  // Space and open skies
  {id: 'galaxy', maxRows: 14, minRows: 7},
  {id: 'constellation', maxRows: 12, minRows: 7},

  // Festivals and events
  {id: 'menorah', maxRows: 14, minRows: 7},
  {id: 'eid-night', maxRows: 14, minRows: 7},
  {id: 'fireworks-skyline', maxRows: 14, minRows: 7, limitedEdition: true},
  {id: 'fireworks-ii', maxRows: 14, minRows: 7, limitedEdition: true},
] as const;

export type ReceiverStyleId = (typeof receiverStyleRegistry)[number]['id'];

export const receiverStyleNames = receiverStyleRegistry.map(style => style.id) as readonly ReceiverStyleId[];
export function receiverNumber(id: ReceiverStyleId): number {
  return receiverStyleNames.indexOf(id) + 1;
}

export const defaultReceiverStyle = 'ultracode' as const satisfies ReceiverStyleId;
export const receiverStyleMetadata = Object.fromEntries(
  receiverStyleRegistry.map(style => [style.id, style])
) as Readonly<Record<ReceiverStyleId, (typeof receiverStyleRegistry)[number]>>;
/** Scenes lit by the real time of day at the place they show. */
export const wallClockReceiverStyles: ReadonlySet<string> = new Set(
  receiverStyleRegistry.filter(style => 'wallClock' in style && style.wallClock).map(style => style.id)
);

const displayNames: Partial<Record<ReceiverStyleId, string>> = {
  ultracode: 'Ultra Code', 'gallop-fine': 'Gallop', leds: 'LEDs', 'radial-eq': 'Radial EQ',
  'xor-texture': 'XOR Texture', 'gta-vi-sunset': 'GTA VI Sunset', 'candy-cane': 'Candy Cane Lane', 'new-year': 'Happy New Year'
};

export function receiverName(id: ReceiverStyleId): string {
  return displayNames[id] ?? id.split('-').map(word => word === 'ii' ? 'II' : word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

export function receiverEdition(id: ReceiverStyleId): string {
  return 'limitedEdition' in receiverStyleMetadata[id] ? 'Limited edition' : '';
}

export function receiverDescription(id: ReceiverStyleId): string {
  const detail = wallClockReceiverStyles.has(id) ? 'live, follows the time of day there' : receiverEdition(id);
  return id + ' (#' + receiverNumber(id) + ')' + (detail ? ' · ' + detail : '');
}

const retiredReceiverStyleNames = [
  'synthwave-sun', 'neon-alley', 'safari-dusk', 'hot-air-balloons', 'deep-sea-whale', 'meteor-shower', 'volcano', 'desert-highway', 'firefly-grove', 'cherry-blossom', 'event-horizon',
  'duplex-wave', 'color-drift', 'undertow', 'cube-tide', 'parallax-slabs', 'voxel-swell',
  'dot-current', 'flip-matrix', 'raster-harp',
  'spin-lattice', 'packet-storm', 'spark-chamber',
  'magnetic-bloom', 'liquid-chrome', 'vector-braid', 'halftone-orbit',
  'sonic-fan', 'raster-disc', 'diamond-current', 'velvet-vortex',
  'din-stack', 'bass-shutters', 'velvet-dither', 'chrome-sweep', 'prism-steps', 'stereo-iris',
  'phosphor-marquee', 'ascii-drive', 'prism-bank', 'gallop', 'gallop-ultrafine',
  'gallop-solid', 'gallop-shaded', 'gallop-dither', 'gallop-hatch', 'gallop-scanline',
  'scope', 'spectrum', 'oscilloscope', 'sdr', 'signal', 'retro', 'neon', 'waterfall',
  'cassette', 'casette', 'stars', 'radio-waves', 'raindrops', 'vinyl', 'soundwave',
  'spectrum-3d', 'tuning-dial', 'rf-constellation', 'rf-constelation', 'sphere', 'mobius',
  's-meter', 'jellyfish', 'prism', 'motion-bars', 'motion-dots', 'motion-braid', 'radar',
  'dual-ripple', 'perspective-floor', 'bloom-bars', 'coral', 'bokeh', 'vector-balls',
  'smoke', 'running-horse', 'tesla-arcs', 'isometric', 'clockwork', 'starlink',
  'stained-glass', 'barcode', 'inkblot', 'wave-stack', 'glitch-blocks', 'motion-area',
  'circuit-pulse', 'shard-field', 'honeycomb', 'magma', 'oil-slick', 'warp-streak',
  'blocks', 'vu-meters', 'dejong', 'truchet', 'termflix-fire', 'termflix-matrix',
  'termflix-plasma', 'termflix-starfield', 'termflix-waterfall', 'termflix-radar', 'wave',
  'life', 'particles', 'pendulum', 'rain', 'fountain', 'flow', 'spiral', 'ocean',
  'lightning', 'ripple', 'snow', 'garden', 'fireflies', 'dna', 'pulse', 'boids', 'lava',
  'sandstorm', 'petals', 'campfire', 'eclipse', 'blackhole', 'rainforest', 'crystallize',
  'hackerman', 'visualizer', 'cells', 'atom', 'automata', 'globe', 'dragon', 'sierpinski',
  'sierpinksi', 'mandelbrot', 'maze', 'nbody', 'langton', 'sort', 'tetris', 'snake',
  'invaders', 'pong', 'flappy-bird', 'reaction-diffusion', 'voronoi', 'orbits',
  'chromatic', 'ferro-crown', 'nautilus', 'vortex-street', 'kinetic-mobile',
  'harmonic-harp', 'neon-transit', 'lantern-drift', 'murmuration', 'koi-shoal',
  'calligraphy', 'aperture-bloom', 'kintsugi', 'sonic-loom', 'river-delta',
  'peacock-plume', 'eclipse-corona', 'cloud-chamber', 'origami-tide', 'tv-static',
  'sunspot', 'plasma', 'metaballs', 'moonlit-tide', 'motion-blob', 'clifford', 'mirror', 'paris',
  'kyoto', 'sahara', 'gallop-herd', 'gallop-plates', 'gallop-dust', 'gallop-echo',
  // Removed in the receiver style review. Keep existing preferences readable.
  'tracker', 'teletext', 'slime-mold', 'starry-night', 'seurat', 'rothko',
  'tape-loading', 'etch-a-sketch', 'gallop-silhouette', 'gallop-neon', 'gallop-quad', 'skyline-synth',
  'chimney', 'gingerbread', 'nutcracker', 'snowman', 'winamp', 'graphic-eq',
  'game-of-life', 'typewriter', 'drum-machine', 'gta-vi-postcard', 'win98-player', 'bathysphere',
  'zen-garden', 'switchboard', 'marble-run', 'vice-radio-wheel', 'leonida-chase', 'vice-billboard',
  'comet', 'bioluminescence', 'fresnel-lens', 'potters-wheel', 'owl', 'curtain-call',
  'sound-ribbon', 'kinetic-type', 'rule-110', 'ultracode-ii', 'pulse-grid-ii', 'lava-lamp-ii',
  'ribbon-ii', 'cascade-ii', 'twister-ii', 'neural-net-ii', 'sumi-ocean-ii', 'wave-interference',
  'led-field', 'spiro-rose', 'sound-bloom', 'spirograph-ii', 'phyllotaxis-ii', 'goniometer-ii',
  'julia-ii', 'twin-ribbons', 'sonique-ribbon', 'wave-braid', 'braille-wave', 'dune-sea',
  'sunrise-eq', 'sheet-music', 'rotozoomer-ii', 'xor-texture-ii', 'log-cabin-quilt', 'quilt-stars',
  'oel-jet', 'advent-calendar', 'stormfront-ii', 'ferris-wheel', 'havana-sunset', 'dubai-dusk',
  'paris-dawn', 'asteroids', 'coffee-steam',
  'loom-weave', 'kilim', 'vhs', 'television-wall', 'liftoff-ii', 'candy-lane',
  'sea-beacon', 'boat-lake-ii', 'tide-clock', 'drive-in', 'cd-changer',
  'bonsai', 'radial-eq-ii', 'harmonograph-ink', 'torus-knot', 'g-force-flow',
  'topo-map', 'seismograph', 'nebula-ii', 'alpine-ii',
  'galaxy-ii', 'chladni-ii', 'flyover-ii', 'fractal-tree-ii', 'vasarely', 'pollock',
  'mystify', 'spin-text', 'moon-phases', 'fireworks', 'winter-village', 'brooklyn-sunset',
  'london-night', 'harbor-cranes', 'amsterdam-canal', 'venice-dusk', 'rio-sunset',
  'lcd-game', 'flying-toasters', 'cat-nap', 'laundromat',
  'orbit-rings', 'sound-field', 'hex-pulse-ii', 'beehive', 'dot-lattice',
  'moire-lines', 'ordered-dither-ii', 'cyclone-ii', 'hypno-spiral', 'tunnel-ii',
  'sound-eclipse', 'lissajous-ii', 'lissajous-tube', 'circle-packing', 'astrolabe',
  'hologram-ii', 'double-helix', 'fern-ii', 'motion-contour', 'pendulum-wave',
  'swell', 'riley-waves', 'wax-flow', 'alchemy', 'ocean-mist',
  'rain-window', 'starlings', 'dandelion', 'equalizer', 'mirror-bars',
  'spectrogram-ii', 'light-wall', 'battery', 'sonar', 'weather-radar',
  'pixel-crush-ii', 'pixel-sort', 'schotter', 'argyle', 'houndstooth',
  'mosaic-drift', 'kandinsky', 'sunburst', 'defrag', 'hex-dump',
  'dot-matrix', 'matrix', 'marquee', 'split-flap', 'sine-scroller',
  'trilogy-orbs', 'planetarium-ii', 'fire-ii', 'bonfire', 'diwali',
  'lunar-new-year', 'sleigh-bells', 'ornaments', 'workshop', 'snow-globe',
  'times-square', 'shanghai-neon', 'vegas-strip', 'miami-synth', 'oel-racer',
  'boombox', 'tape-deck', 'music-box', 'brick-breaker', 'space-invaders',
  'serpent', 'maze-chase', 'pinball', 'minesweeper', 'oel-dolphins',
  'terrarium',
  'phosphene-ii', 'harmonograph', 'lorenz', 'mandala', 'newton-ii',
  'milkdrop', 'energy-bliss', 'scope-peaks', 'retro-stripes', 'caustics',
  'crossfade-ii', 'holi', 'led-ladder', 'rose-window', 'marbling',
  'pipes', 'light-prism', 'head-unit', 'dial-scale', 'vu-needles',
  'tube-amp', 'telegraph', 'minidisc', 'nixie-deck', 'metronome',
  'marching-band', 'aquarium',
  'ripple-code', 'ink-bloom', 'aura', 'soda-fizz', 'rubens-tube',
  'spikes', 'piano-roll', 'arc-tiles', 'weave-lines', 'zellige',
  'kaleidoscope-ii', 'klimt', 'glyph-tide', 'aurora-cabin', 'manhattan-henge',
  'manhattan-snow', 'moscow-snow', 'gta-vi-neon', 'elevator', 'radio-tower',
  'bounce-party', 'solitaire', 'gallop-ascii', 'gallop-led',
  'breathe', 'phyllotaxis', 'kaleidoscope', 'epicycles', 'gyroscope', 'plenoptic',
  'silk-fold', 'bars-and-waves', 'subway-map', 'paddle-ball', 'chess-match', 'heartbeat', 'infinity-mirror', 'hourglass', 'falling-blocks'
] as const;

const retiredReceiverStyles = new Set<string>(retiredReceiverStyleNames);

export function migrateReceiverStyle(value: unknown): unknown {
  if (value === 'sumi-mountains' || value === 'moonlit-tide') {
    return 'sumi-ocean';
  }
  if (value === 'golden-gate' || value === 'golden-gate-fog' || value === 'golden-gate-sunset' || value === 'golden-gate-night') return 'golden-gate-live';
  if (value === 'manhattan' || value === 'skyline' || value === 'skyline-dawn') return 'manhattan-harbor';
  if (value === 'skyline-rain') return 'seattle-drizzle';
  if (value === 'storm-lighthouse') return 'lighthouse';
  if (value === 'cairo-dusk') return 'cairo';

  return typeof value === 'string' && retiredReceiverStyles.has(value) ? defaultReceiverStyle : value;
}
