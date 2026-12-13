import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {JsonLibraryStore} from '../storage/store.js';
import {ProviderManager} from './provider-manager.js';

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'radiocli-directory-'));
  vi.stubEnv('RADIOCLI_HOME', home);
  vi.stubEnv('RADIOCLI_OFFLINE', '0');
  vi.stubEnv('RADIOCLI_LOW_BANDWIDTH', '0');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(home, {recursive: true, force: true});
});

it('uses only the requested directory, resumes by source offset and resolves a portable ID', async () => {
  const store = new JsonLibraryStore(), providers = new ProviderManager();
  const settings = {...store.settings(), enableRadioGarden: true};
  const row = {id: 42, name: 'FM\u001b[31m One', stream_url: 'https://radio.example/live', country: 'FR', content_type: 'audio/mpeg'};
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({stations: [row, {...row, id: 3, stream_url: 'file:///local'}], next_offset: 2}))
    .mockResolvedValueOnce(Response.json({stations: [{...row, id: 43}], next_offset: null}))
    .mockResolvedValueOnce(Response.json({station: row}));
  vi.stubGlobal('fetch', fetch);
  const query = 'online: café & jazz', options = {limit: 2, countryCode: 'FR'};
  const first = await providers.searchPage(query, settings, options);
  expect(first.items).toMatchObject([{name: 'FM One', id: 'online-42', codec: 'MP3', countryCode: 'FR'}]);
  expect(new URL(fetch.mock.calls[0]![0]).searchParams.get('q')).toBe('café & jazz');
  await expect(providers.searchPage('online:other', settings, {...options, cursor: first.nextCursor})).rejects.toThrow(/cursor/);
  const last = await providers.searchPage(query, settings, {...options, cursor: first.nextCursor});
  expect(new URL(fetch.mock.calls[1]![0]).searchParams.get('offset')).toBe('2');
  expect(last).toMatchObject({exhausted: true, items: [{id: 'online-43'}]});
  const station = await new ProviderManager().byId('playlist', 'online-42');
  expect(station).toEqual(first.items[0]);
  store.toggleFavorite(station!);
  expect(new JsonLibraryStore().snapshot().favorites[0]).toMatchObject({id: 'online-42', streamUrl: row.stream_url});
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('filters and pages Icecast locally, ignores unplayable rows and reuses the offline cache', async () => {
  const entry = (url: string) => `<entry><server_name>Jazz &amp; Soul</server_name><genre>Blues</genre><bitrate>128</bitrate><server_type>audio/mpeg</server_type><listen_url>${url}</listen_url></entry>`;
  const urls = ['', 'file:///local', 'https://a.example/live', 'https://a.example/live', 'http://b.example/a?x=1&amp;y=2'];
  const fetch = vi.fn(async () => new Response('<directory>' + urls.map(entry).join('') + '</directory>'));
  vi.stubGlobal('fetch', fetch);
  const settings = new JsonLibraryStore().settings(), providers = new ProviderManager();
  const stations = await providers.search('icecast:blues jazz', settings, {limit: 1, offset: 1, codec: 'MP3'});
  expect(stations).toMatchObject([{name: 'Jazz & Soul', streamUrl: 'http://b.example/a?x=1&y=2', bitrate: 128}]);
  expect(String(fetch.mock.calls[0]?.at(0))).toBe('https://dir.xiph.org/yp.xml');
  vi.stubEnv('RADIOCLI_OFFLINE', '1');
  const reopened = new ProviderManager();
  expect(await reopened.byId('playlist', stations[0]!.id)).toEqual(stations[0]);
  expect(await reopened.resolve(stations[0]!)).toEqual({name: 'Jazz & Soul', url: stations[0]!.streamUrl});
  await expect(reopened.search('online:news', settings)).rejects.toThrow(/offline/);
  expect(fetch).toHaveBeenCalledOnce();
});

it('honors bandwidth limits, cancellation and malformed IDs without contacting a directory', async () => {
  const settings = new JsonLibraryStore().settings(), providers = new ProviderManager();
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  vi.stubEnv('RADIOCLI_LOW_BANDWIDTH', '1');
  await expect(providers.search('icecast:jazz', settings)).rejects.toThrow(/low-bandwidth/);
  await expect(providers.search('online:jazz', settings, {signal: AbortSignal.abort()})).rejects.toThrow();
  expect(await providers.byId('playlist', 'online-1/other')).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});
