import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {setImmediate as nextEventLoopTurn} from 'node:timers/promises';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {ProviderCache} from './cache.js';
import {RadioBrowserProvider} from './radio-browser.js';

const roots: string[] = [];

describe('RadioBrowserProvider', () => {
  it.each([null, {error: 'temporary failure'}])('rejects malformed successful station data before selecting a mirror or caching it: %j', async malformed => {
    const fetch = mockFetch(url => url.hostname === 'bad.example.test' ? jsonResponse(malformed) : jsonResponse([
      {stationuuid: 'good', name: 'Good', url_resolved: 'https://stream.example.test/live'}, {invalid: true}
    ]));
    const provider = new RadioBrowserProvider(['https://bad.example.test', 'https://good.example.test'], cacheForTest());
    await expect(provider.popular()).resolves.toMatchObject([{id: 'good', name: 'Good'}]);
    await expect(provider.popular()).resolves.toMatchObject([{id: 'good'}]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.useRealTimers();

    for (const root of roots.splice(0)) {
      rmSync(root, {recursive: true, force: true});
    }
  });

  it('normalizes, dedupes, filters, and scores search results deterministically', async () => {
    const fetch = mockFetch(url => {
      const searchBy = ['name', 'tag', 'country', 'language'].find(key => url.searchParams.has(key));
      expect(url.searchParams.get('codec')).toBe('MP3');
      expect(url.searchParams.get('language')).toBe('English');
      expect(url.searchParams.get('hidebroken')).toBe('true');

      if (searchBy === 'name') {
        return jsonResponse([
          {
            stationuuid: 'tokyo-jazz',
            name: '  Tokyo   Jazz FM  ',
            url_resolved: ' https://stream.example.com/resolved.mp3 ',
            url: 'https://stream.example.com/raw.mp3',
            homepage: ' https://station.example.com ',
            favicon: ' https://station.example.com/icon.png ',
            tags: 'jazz, tokyo, city, late night, piano, live, public, fm, extra',
            country: ' Japan ',
            countrycode: 'jp',
            state: ' Tokyo ',
            language: 'English, Japanese',
            languagecodes: 'en, ja',
            votes: 42,
            codec: 'MP3',
            bitrate: 192,
            hls: 1,
            lastcheckok: true,
            clickcount: 25,
            geo_lat: 35.6762,
            geo_long: 139.6503
          },
          {
            stationuuid: 'low-bitrate',
            name: 'Tokyo Jazz Low',
            tags: 'jazz,tokyo',
            country: 'Japan',
            countrycode: 'JP',
            language: 'English',
            codec: 'MP3',
            bitrate: 64,
            clickcount: 100
          }
        ]);
      }

      if (searchBy === 'tag') {
        return jsonResponse([
          {
            stationuuid: 'tokyo-jazz',
            name: 'Duplicate Tokyo Jazz',
            tags: 'jazz',
            country: 'Japan',
            countrycode: 'JP',
            language: 'English',
            codec: 'MP3',
            bitrate: 192,
            clickcount: 9000
          },
          {
            stationuuid: 'popular-jazz',
            name: 'Popular Beats',
            tags: 'jazz',
            country: 'United States',
            countrycode: 'US',
            language: 'English',
            codec: 'MP3',
            bitrate: 256,
            clickcount: 1_000_000
          }
        ]);
      }

      return jsonResponse([]);
    });

    const provider = new RadioBrowserProvider(['https://primary.example'], cacheForTest());
    const results = await provider.search('Tokyo Jazz', {limit: 5, codec: 'MP3', language: 'English', minBitrate: 128});

    expect(fetch).toHaveBeenCalledTimes(4);
    expect(fetch.mock.calls.every(([input]) => new URL(String(input)).searchParams.get('offset') === '0')).toBe(true);
    expect(results.map(station => station.id)).toEqual(['tokyo-jazz', 'popular-jazz']);
    expect(results[0]).toMatchObject({
      provider: 'radio-browser',
      name: 'Tokyo Jazz FM',
      country: 'Japan',
      countryCode: 'JP',
      state: 'Tokyo',
      language: 'English, Japanese',
      languageCodes: ['en', 'ja'],
      codec: 'MP3',
      bitrate: 192,
      streamUrl: 'https://stream.example.com/resolved.mp3',
      homepage: 'https://station.example.com',
      hls: true,
      lastCheckedOk: true,
      latitude: 35.6762,
      longitude: 139.6503
    });
    expect(results[0]?.tags).toEqual(['jazz', 'tokyo', 'city', 'late night', 'piano', 'live', 'public', 'fm']);
  });

  it('builds a stable merged search page before applying the requested offset', async () => {
    const rows = Array.from({length: 12}, (_, index) => ({
      stationuuid: `station-${index}`,
      name: `Jazz Station ${index}`,
      url: `https://stream.example.com/${index}.mp3`,
      clickcount: 12 - index
    }));
    const fetch = mockFetch(url => {
      expect(url.searchParams.get('offset')).toBe('0');
      expect(url.searchParams.get('limit')).toBe('12');
      return jsonResponse(rows);
    });

    const provider = new RadioBrowserProvider(['https://primary.example'], cacheForTest());
    const results = await provider.search('Jazz', {limit: 2, offset: 10});

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(results.map(station => station.id)).toEqual(['station-10', 'station-11']);
  });

  it('bounds broad multi-word searches to ten directory requests', async () => {
    const fetch = mockFetch(() => jsonResponse([]));
    const provider = new RadioBrowserProvider(['https://primary.example'], cacheForTest());

    await provider.search('late night public jazz radio', {limit: 20});

    expect(fetch).toHaveBeenCalledTimes(10);
  });

  it('falls back across mirrors and reuses fresh cached responses', async () => {
    const fetch = mockFetch(url => {
      if (url.origin === 'https://primary.example') {
        return jsonResponse({message: 'unavailable'}, {status: 503, statusText: 'Service Unavailable'});
      }

      return jsonResponse([
        {name: 'Japan', iso_3166_1: 'jp', stationcount: 500},
        {name: 'Empty', iso_3166_1: 'zz', stationcount: 0}
      ]);
    });

    const provider = new RadioBrowserProvider(['https://primary.example', 'https://secondary.example'], cacheForTest());
    const countries = await provider.countries(10);

    expect(countries).toEqual([{name: 'Japan', code: 'JP', stationCount: 500}]);
    expect(fetch.mock.calls.map(([input]) => String(input))).toEqual([
      'https://primary.example/json/countries?hidebroken=true',
      'https://secondary.example/json/countries?hidebroken=true'
    ]);

    fetch.mockClear();
    await expect(provider.countries(10)).resolves.toEqual(countries);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('discovers the current Radio Browser servers and ignores unsafe or non-HTTPS SRV records', async () => {
    const resolveSrv = vi.fn(async () => [
      {name: 'de1.api.radio-browser.info', port: 443, priority: 1, weight: 1},
      {name: 'DE1.api.radio-browser.info.', port: 443, priority: 1, weight: 1},
      {name: 'wrong.example.com', port: 443, priority: 1, weight: 100},
      {name: 'insecure.api.radio-browser.info', port: 80, priority: 1, weight: 100}
    ]);
    const fetch = mockFetch(url => {
      if (url.origin === 'https://all.api.radio-browser.info') {
        return jsonResponse({message: 'unavailable'}, {status: 503, statusText: 'Service Unavailable'});
      }
      if (url.pathname === '/json/stats') return jsonResponse({stations: 500});
      return jsonResponse([{name: 'Japan', iso_3166_1: 'jp', stationcount: 500}]);
    });
    const provider = new RadioBrowserProvider(undefined, cacheForTest(), {resolveSrv});

    await expect(provider.countries(10)).resolves.toEqual([{name: 'Japan', code: 'JP', stationCount: 500}]);
    expect(resolveSrv).toHaveBeenCalledOnce();
    expect(resolveSrv).toHaveBeenCalledWith('_api._tcp.radio-browser.info');
    expect(fetch.mock.calls.map(([input]) => new URL(String(input)).origin)).toEqual([
      'https://all.api.radio-browser.info',
      'https://de1.api.radio-browser.info'
    ]);

    fetch.mockClear();
    await provider.health();
    expect(resolveSrv).toHaveBeenCalledOnce();
  });

  it('retries mirror discovery after a temporary DNS failure', async () => {
    const resolveSrv = vi.fn()
      .mockRejectedValueOnce(Object.assign(new Error('temporary DNS failure'), {code: 'EAI_AGAIN'}))
      .mockResolvedValueOnce([{name: 'de1.api.radio-browser.info', port: 443, priority: 1, weight: 1}]);
    const fetch = mockFetch(url => url.origin === 'https://de1.api.radio-browser.info'
      ? jsonResponse([{name: 'Japan', iso_3166_1: 'jp', stationcount: 500}])
      : jsonResponse({message: 'unavailable'}, {status: 503, statusText: 'Service Unavailable'}));
    const provider = new RadioBrowserProvider(undefined, cacheForTest(), {resolveSrv});

    await expect(provider.countries(10)).rejects.toThrow(/unavailable/i);
    await expect(provider.countries(10)).resolves.toEqual([{name: 'Japan', code: 'JP', stationCount: 500}]);
    expect(resolveSrv).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls.some(([input]) => new URL(String(input)).origin === 'https://de1.api.radio-browser.info')).toBe(true);
  });

  it('uses the canonical endpoint without waiting for DNS service discovery when it is healthy', async () => {
    const resolveSrv = vi.fn(() => new Promise<never>(() => {}));
    const fetch = mockFetch(() => jsonResponse([{name: 'Japan', iso_3166_1: 'jp', stationcount: 500}]));
    const provider = new RadioBrowserProvider(undefined, cacheForTest(), {resolveSrv});

    await expect(provider.countries(10)).resolves.toEqual([{name: 'Japan', code: 'JP', stationCount: 500}]);
    expect(fetch).toHaveBeenCalledOnce();
    expect(resolveSrv).not.toHaveBeenCalled();
  });

  it('recovers an EAI_AGAIN lookup with the TLS-preserving system-resolver fallback', async () => {
    const systemFetch = mockFetch(() => {
      throw new TypeError('fetch failed', {cause: Object.assign(new Error('temporary failure in name resolution'), {code: 'EAI_AGAIN'})});
    });
    const fallbackFetch = vi.fn(async (_input: string | URL, _init?: RequestInit) => jsonResponse([
      {stationuuid: 'recovered-fm', name: 'Recovered FM', url: 'https://stream.example/live'}
    ]));
    const provider = new RadioBrowserProvider(
      ['https://all.api.radio-browser.info'],
      cacheForTest(),
      {fetchWithSystemResolver: fallbackFetch, allowsDirectDnsFallback: () => true}
    );

    await expect(provider.popular(1)).resolves.toMatchObject([{id: 'recovered-fm', name: 'Recovered FM'}]);
    expect(systemFetch).toHaveBeenCalledOnce();
    expect(fallbackFetch).toHaveBeenCalledOnce();
    expect(String(fallbackFetch.mock.calls[0]?.[0])).toContain('all.api.radio-browser.info/json/stations/search');
  });

  it('does not use the direct DNS fallback when proxy routing forbids it', async () => {
    const systemFetch = mockFetch(() => {
      throw new TypeError('fetch failed', {cause: Object.assign(new Error('temporary failure in name resolution'), {code: 'EAI_AGAIN'})});
    });
    const fallbackFetch = vi.fn(async (_input: string | URL, _init?: RequestInit) => jsonResponse([]));
    const provider = new RadioBrowserProvider(
      ['https://all.api.radio-browser.info'],
      cacheForTest(),
      {fetchWithSystemResolver: fallbackFetch, allowsDirectDnsFallback: () => false}
    );

    await expect(provider.popular(1)).rejects.toThrow(/EAI_AGAIN|temporary failure|fetch failed/i);
    expect(systemFetch).toHaveBeenCalledOnce();
    expect(fallbackFetch).not.toHaveBeenCalled();
  });

  it('returns stale cached data when every mirror is offline', async () => {
    const cacheFile = cacheFileForTest();
    writeFileSync(
      cacheFile,
      JSON.stringify({
        version: 1,
        entries: {
          '/json/stations/search?hidebroken=true&limit=1&order=clickcount&reverse=true': {
            createdAt: Date.now() - 60 * 60 * 1000,
            value: [
              {
                stationuuid: 'cached-fm',
                name: 'Cached FM',
                tags: 'offline',
                url: 'https://cached.example.com/live.mp3',
                clickcount: 2
              }
            ]
          }
        }
      }),
      'utf8'
    );
    const fetch = mockFetch(() => {
      throw new Error('network offline');
    });

    const provider = new RadioBrowserProvider(['https://primary.example', 'https://secondary.example'], new ProviderCache(cacheFile));
    const stations = await provider.popular(1);

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(stations).toHaveLength(1);
    expect(stations[0]).toMatchObject({
      id: 'cached-fm',
      name: 'Cached FM',
      streamUrl: 'https://cached.example.com/live.mp3'
    });
  });

  it('uses stale cached startup results immediately in explicit offline mode', async () => {
    vi.stubEnv('RADIOCLI_OFFLINE', '1');
    const cache = cachedEntry('/json/stations/search?hidebroken=true&limit=1&order=clickcount&reverse=true', [
      {stationuuid: 'offline-fm', name: 'Offline FM', url: 'https://stream.example/live.mp3'}
    ], Date.now() - 60 * 60 * 1000);
    const fetch = mockFetch(() => {throw new Error('Network must not be attempted.');});
    const provider = new RadioBrowserProvider(['https://primary.example', 'https://secondary.example'], cache);
    expect(await provider.popular(1)).toMatchObject([{id: 'offline-fm', streamUrl: 'https://stream.example/live.mp3'}]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reports an offline cache miss without trying a mirror', async () => {
    vi.stubEnv('RADIOCLI_OFFLINE', '1');
    const fetch = mockFetch(() => jsonResponse([]));
    const provider = new RadioBrowserProvider(['https://primary.example'], cacheForTest());
    await expect(provider.popular(1)).rejects.toThrow(/offline.*cache|cache.*offline/i);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('falls back to a second location service when the first is rate limited or unusable', async () => {
    const answers: Record<string, () => Response> = {
      'ipapi.co': () => jsonResponse({error: true, reason: 'RateLimited'}, {status: 429}),
      'ipwho.is': () => jsonResponse({success: true, city: 'Lagos', region: 'Lagos', country: 'Nigeria', country_code: 'NG', latitude: 6.45, longitude: 3.39})
    };
    const fetch = mockFetch(url => answers[url.hostname]!());
    const provider = new RadioBrowserProvider(['https://primary.example'], cacheForTest());
    expect(await provider.detectLocation()).toEqual({city: 'Lagos', region: 'Lagos', country: 'Nigeria', countryCode: 'NG', latitude: 6.45, longitude: 3.39, source: 'ipwho.is'});
    expect(fetch.mock.calls.map(([input]) => new URL(String(input)).hostname)).toEqual(['ipapi.co', 'ipwho.is']);

    for (const invalid of [{latitude: 91}, {longitude: -181}, {error: true}]) {
      answers['ipapi.co'] = () => jsonResponse({latitude: 0, longitude: 0, ...invalid});
      expect(await provider.detectLocation()).toMatchObject({source: 'ipwho.is'});
    }

    answers['ipapi.co'] = () => jsonResponse({city: 'Paris', country_name: 'France', country_code: 'FR', latitude: 48.85, longitude: 2.35});
    fetch.mockClear();
    expect(await provider.detectLocation()).toMatchObject({country: 'France', source: 'ipapi.co'});
    expect(fetch).toHaveBeenCalledOnce();

    answers['ipapi.co'] = () => {throw new Error('connection reset');};
    answers['ipwho.is'] = () => jsonResponse({success: false, message: 'Reserved range'});
    expect(await provider.detectLocation()).toBeNull();
  });

  it('does not vote, locate, or resolve externally when offline and retains a supplied stream URL', async () => {
    vi.stubEnv('RADIOCLI_OFFLINE', '1');
    const fetch = mockFetch(() => {throw new Error('Network must not be attempted.');});
    const provider = new RadioBrowserProvider(['https://primary.example'], cacheForTest());
    const station = {...radioBrowserStation('saved'), streamUrl: 'https://stream.example/live.mp3'};
    expect(await provider.vote(station)).toBe(false);
    expect(await provider.detectLocation()).toBeNull();
    expect(await provider.resolve(station)).toEqual({url: station.streamUrl, name: station.name});
    expect(fetch).not.toHaveBeenCalled();
  });

  it('avoids an uncached atlas in low-bandwidth mode while ordinary directory requests still work', async () => {
    vi.stubEnv('RADIOCLI_LOW_BANDWIDTH', '1');
    const fetch = mockFetch(() => jsonResponse([{stationuuid: 'small-list', name: 'Small list'}]));
    const provider = new RadioBrowserProvider(['https://primary.example'], cacheForTest());
    await expect(provider.nearby({latitude: 48.8, longitude: 2.3, source: 'test'})).rejects.toThrow(/low.bandwidth.*cache|cache.*low.bandwidth/i);
    expect(fetch).not.toHaveBeenCalled();
    expect(await provider.popular(1)).toMatchObject([{id: 'small-list'}]);
    expect(fetch).toHaveBeenCalledOnce();
    expect(await provider.search('small', {limit: 1})).toMatchObject([{id: 'small-list'}]);
  });

  it('uses a bounded stale atlas in low-bandwidth mode without refreshing it', async () => {
    vi.stubEnv('RADIOCLI_LOW_BANDWIDTH', '1');
    const cache = cachedEntry('/json/stations/search?has_geo_info=true&hidebroken=true&limit=100000&order=name', [
      {stationuuid: 'cached-nearby', name: 'Cached nearby', geo_lat: 48.8, geo_long: 2.3}
    ], Date.now() - 7 * 60 * 60 * 1000);
    const fetch = mockFetch(() => jsonResponse([]));
    const provider = new RadioBrowserProvider(['https://primary.example'], cache);
    expect(await provider.nearby({latitude: 48.8, longitude: 2.3, source: 'test'}, 1)).toMatchObject([{id: 'cached-nearby'}]);
    expect(fetch).not.toHaveBeenCalled();
  });

  for (const host of ['127.0.0.1', '::1']) {
    it(`uses native fetch to read a real ${host} directory endpoint`, async context => {
      let requests = 0;
      const server = createServer((_request, response) => {requests += 1;response.end(JSON.stringify([{name: 'Japan', iso_3166_1: 'jp', stationcount: 1}]));});
      try {
        await new Promise<void>((resolve, reject) => {server.once('error', reject);server.listen(0, host, resolve);});
      } catch (error) {
        if (host === '::1' && ['EAFNOSUPPORT', 'EPROTONOSUPPORT', 'EADDRNOTAVAIL'].includes((error as NodeJS.ErrnoException).code ?? '')) context.skip('The host does not provide IPv6 loopback.');
        throw error;
      }
      try {
        const address = server.address();
        if (!address || typeof address === 'string') throw new Error('No listener address.');
        const provider = new RadioBrowserProvider([`http://${host === '::1' ? '[::1]' : host}:${address.port}`], cacheForTest());
        expect(await provider.countries()).toEqual([{name: 'Japan', code: 'JP', stationCount: 1}]);
        expect(requests).toBe(1);
      } finally {
        server.closeAllConnections();
        await new Promise<void>(resolve => server.close(() => resolve()));
      }
    });
  }

  it('loads country stations with limit and offset pagination', async () => {
    const fetch = mockFetch(url => {
      expect(url.pathname).toBe('/json/stations/search');
      expect(url.searchParams.get('countrycode')).toBe('US');
      expect(url.searchParams.get('hidebroken')).toBe('true');
      expect(url.searchParams.get('limit')).toBe('120');
      expect(url.searchParams.get('offset')).toBe('240');
      expect(url.searchParams.get('order')).toBe('clickcount');
      expect(url.searchParams.get('reverse')).toBe('true');

      return jsonResponse([
        {
          stationuuid: 'third-page-fm',
          name: 'Third Page FM',
          country: 'United States',
          countrycode: 'US',
          clickcount: 10
        }
      ]);
    });

    const provider = new RadioBrowserProvider(['https://primary.example'], cacheForTest());
    const stations = await provider.byCountry('us', 120, 240);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(stations.map(station => station.id)).toEqual(['third-page-fm']);
  });

  it('ranks nearby stations from the full geotagged atlas instead of a popular subset', async () => {
    const fetch = mockFetch(url => {
      expect(url.pathname).toBe('/json/stations/search');
      expect(url.searchParams.get('hidebroken')).toBe('true');
      expect(url.searchParams.get('has_geo_info')).toBe('true');
      expect(url.searchParams.get('limit')).toBe('100000');
      expect(url.searchParams.get('order')).toBe('name');

      return jsonResponse([
        {
          stationuuid: 'tokyo-popular',
          name: 'Tokyo Popular',
          country: 'Japan',
          clickcount: 1_000_000,
          geo_lat: 35.6762,
          geo_long: 139.6503
        },
        {
          stationuuid: 'paris-local',
          name: 'Paris Local',
          country: 'France',
          clickcount: 0,
          geo_lat: 48.8566,
          geo_long: 2.3522
        },
        {
          stationuuid: 'paris-nearby',
          name: 'Paris Nearby',
          country: 'France',
          clickcount: 2,
          geo_lat: 48.86,
          geo_long: 2.35
        },
        {
          stationuuid: 'missing-geo',
          name: 'Missing Geo',
          country: 'France',
          clickcount: 999
        }
      ]);
    });

    const provider = new RadioBrowserProvider(['https://primary.example'], cacheForTest());
    const parisStations = await provider.nearby({latitude: 48.8566, longitude: 2.3522, source: 'test'}, 2);

    expect(parisStations.map(station => station.id)).toEqual(['paris-local', 'paris-nearby']);
    expect(parisStations[0]?.distanceKm).toBeCloseTo(0);
    expect(fetch).toHaveBeenCalledTimes(1);

    const tokyoStations = await provider.nearby({latitude: 35.6762, longitude: 139.6503, source: 'test'}, 1);
    expect(tokyoStations.map(station => station.id)).toEqual(['tokyo-popular']);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('gives large atlas downloads a size-aware timeout before trying another mirror', async () => {
    vi.useFakeTimers();
    let started!: () => void;
    const requestStarted = new Promise<void>(resolve => {started = resolve;});
    const fetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        started();
        init?.signal?.addEventListener('abort', () => reject(new Error('atlas attempt aborted')), {once: true});
      })
    );
    vi.stubGlobal('fetch', fetch);
    const provider = new RadioBrowserProvider(
      ['https://primary.example', 'https://secondary.example'],
      cacheForTest()
    );

    const request = provider
      .nearby({latitude: 48.8566, longitude: 2.3522, source: 'test'}, 2)
      .then(() => null, error => error as Error);
    // Cache I/O is asynchronous; measure the network deadline from its start.
    await requestStarted;
    await vi.advanceTimersByTimeAsync(5_001);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(25_000);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(30_000);
    await expect(request).resolves.toMatchObject({message: expect.stringMatching(/Radio Browser unavailable/)});
    vi.useRealTimers();
  });

  it('keeps atlas normalization, deduplication, and ranking stable across input-friendly batches', async () => {
    const rows: unknown[] = Array.from({length: 1100}, (_, index) => ({stationuuid: `far-${index}`, name: `Far ${index}`, geo_lat: 55, geo_long: -80}));
    rows[0] = {stationuuid: 'missing-first', name: 'Invalid coordinates', geo_lat: 100, geo_long: 2.3522};
    rows[1] = {stationuuid: 'recovered', name: 7};
    rows[249] = {stationuuid: 'boundary', name: '  東京 · Rádio  ', tags: 'jazz,world', countrycode: 'fr', url_resolved: 'https://example.test/live', geo_lat: 48.8566, geo_long: 2.3522, lastcheckok: 1};
    rows[251] = {stationuuid: 'quality', name: 'Quality Radio', geo_lat: 48.8566, geo_long: 2.3522, lastcheckok: 1, clickcount: 1000};
    rows[500] = {stationuuid: 'boundary', name: 'Later duplicate', geo_lat: 48.8566, geo_long: 2.3522};
    rows[700] = {stationuuid: 'missing-first', name: 'Later valid coordinates', geo_lat: 48.8566, geo_long: 2.3522};
    rows[750] = {stationuuid: 'recovered', name: 'Recovered', geo_lat: 48.8566, geo_long: 2.3522};
    const cache = cacheForTest();
    vi.spyOn(cache, 'getAsync').mockResolvedValue(rows);
    const fetch = mockFetch(() => {throw new Error('Cached atlas must not fetch.');});
    const provider = new RadioBrowserProvider(['https://primary.example'], cache);
    const location = {latitude: 48.8566, longitude: 2.3522, source: 'test'};
    const events: string[] = [];
    const loading = provider.nearby(location, 2000).then(stations => {events.push('loaded'); return stations;});
    await nextEventLoopTurn();
    events.push('input');
    const stations = await loading;
    expect(events).toEqual(['input', 'loaded']);
    expect(stations.slice(0, 3).map(station => station.id)).toEqual(['quality', 'boundary', 'recovered']);
    expect(stations[1]).toMatchObject({name: '東京 · Rádio', tags: ['jazz', 'world'], countryCode: 'FR', streamUrl: 'https://example.test/live', distanceKm: 0});
    expect(stations.filter(station => station.id === 'boundary')).toHaveLength(1);
    expect(stations.some(station => station.id === 'missing-first')).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    events.length = 0;
    const ranking = provider.nearby(location, 3).then(stations => {events.push('ranked'); return stations;});
    await nextEventLoopTurn();
    events.push('input');
    expect((await ranking).map(station => station.id)).toEqual(['quality', 'boundary', 'recovered']);
    expect(events).toEqual(['input', 'ranked']);
  });

  it('upvotes Radio Browser stations and ignores non-Radio-Browser stations', async () => {
    const fetch = mockFetch(url => {
      expect(url.pathname).toBe('/json/vote/tokyo-jazz');
      return jsonResponse({ok: true, message: 'voted'});
    });

    const provider = new RadioBrowserProvider(['https://primary.example'], cacheForTest());

    await expect(provider.vote(radioBrowserStation('tokyo-jazz'))).resolves.toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);

    await expect(provider.vote({...radioBrowserStation('imported'), provider: 'playlist'})).resolves.toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('sends a User-Agent that carries the package version', async () => {
    let sentUserAgent: string | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        sentUserAgent = new Headers(init?.headers).get('User-Agent') ?? undefined;
        return jsonResponse({ok: true});
      })
    );

    const provider = new RadioBrowserProvider(['https://primary.example'], cacheForTest());
    await provider.vote(radioBrowserStation('tokyo-jazz'));

    expect(sentUserAgent).toMatch(/^radiocli\/\d+\.\d+\.\d+/);
  });
});

function radioBrowserStation(id: string): import('../types.js').Station {
  return {id, provider: 'radio-browser', name: id, tags: []};
}

function mockFetch(handler: (url: URL) => Response | Promise<Response>): ReturnType<typeof vi.fn> {
  const fetch = vi.fn((input: RequestInfo | URL) => handler(new URL(String(input))));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function jsonResponse(value: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(value), {
    status: init.status ?? 200,
    statusText: init.statusText ?? 'OK',
    headers: {'content-type': 'application/json'}
  });
}

function cacheForTest(): ProviderCache {
  return new ProviderCache(cacheFileForTest());
}

function cachedEntry(key: string, value: unknown, createdAt: number): ProviderCache {
  const file = cacheFileForTest();
  writeFileSync(file, JSON.stringify({version: 1, entries: {[key]: {createdAt, value}}}));
  return new ProviderCache(file);
}

function cacheFileForTest(): string {
  const root = mkdtempSync(join(tmpdir(), 'radiocli-provider-'));
  roots.push(root);
  return join(root, 'cache.json');
}
