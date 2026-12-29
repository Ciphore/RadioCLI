import {createHash} from 'node:crypto';
import {setImmediate as yieldTurn} from 'node:timers/promises';
import {z} from 'zod';
import {networkPolicy, withExternalResponse} from '../platform/network.js';
import {sanitizeTerminalText} from '../safety.js';
import type {DiscoveryPage, DiscoveryPageOptions, Station} from '../types.js';
import {userAgent} from '../version.js';
import {ProviderCache} from './cache.js';
import {abortable, DiscoverySessions} from './discovery-session.js';

const onlineBase = 'https://www.onlineradios.app/api/v1/stations';
const icecastUrl = 'https://dir.xiph.org/yp.xml';
const onlineRow = z.object({
  id: z.number().int().positive(), name: z.string(), stream_url: z.string(),
  country: z.string().regex(/^[a-z]{2}$/i).nullish(), tags: z.array(z.string()).nullish(), content_type: z.string().nullish()
});
const onlinePage = z.object({stations: z.array(z.unknown()).max(100), next_offset: z.number().int().nullable()});
const headers = {'User-Agent': userAgent()};

function stream(value: string, httpsOnly = false): string | undefined {
  try {
    const url = new URL(value);
    if (url.username || url.password || (url.protocol !== 'https:' && (httpsOnly || url.protocol !== 'http:'))) return;
    return url.href;
  } catch { return; }
}

function codec(type?: string | null): string | undefined {
  const format = sanitizeTerminalText(type?.split(';')[0]?.split('/')[1])?.toUpperCase();
  return format === 'MPEG' ? 'MP3' : format;
}

// Use namespaced playlist IDs for direct streams. Older RadioCLI releases
// validate the provider enum when opening a shared library.
function onlineStation(row: unknown): Station | undefined {
  const parsed = onlineRow.safeParse(row);
  if (!parsed.success) return;
  const data = parsed.data, streamUrl = stream(data.stream_url, true), name = sanitizeTerminalText(data.name);
  if (!name || !streamUrl) return;
  return {provider: 'playlist', id: 'online-' + data.id, name, streamUrl, countryCode: data.country?.toUpperCase(),
    codec: codec(data.content_type), tags: (data.tags ?? []).flatMap(tag => sanitizeTerminalText(tag) ?? [])};
}

async function onlineRequest(url: URL, signal?: AbortSignal): Promise<unknown> {
  return withExternalResponse(url, {timeoutMs: 10000, maxResponseBytes: 1024 * 1024, init: {headers, signal}}, async response => {
    if (!response.ok) throw new Error(`Online Radios request failed (${response.status}).`);
    return response.json();
  });
}

// Xiph publishes a flat sequence of entries. Read only literal fields and
// predefined entities, ignoring metadata like the current track.
function field(entry: string, key: string): string {
  const start = entry.indexOf('<' + key + '>');
  if (start < 0) return '';
  const end = entry.indexOf('</' + key + '>', start);
  if (end < 0) return '';
  return entry.slice(start + key.length + 2, end).trim().replaceAll('&quot;', '"').replaceAll('&apos;', "'")
    .replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
}

async function parseIcecast(xml: string, signal?: AbortSignal): Promise<Station[]> {
  const stations = new Map<string, Station>();
  let count = 0;
  let pos = xml.indexOf('<entry>');
  while (pos !== -1) {
    const bodyStart = pos + 7;
    const next = xml.indexOf('<entry>', bodyStart);
    const entry = next === -1 ? xml.slice(bodyStart) : xml.slice(bodyStart, next);
    pos = next;
    if (++count % 500 === 0) { await yieldTurn(); signal?.throwIfAborted(); }
    const streamUrl = stream(field(entry, 'listen_url'));
    if (!streamUrl || stations.has(streamUrl)) continue;
    const name = sanitizeTerminalText(field(entry, 'server_name'));
    if (!name) continue;
    const genre = sanitizeTerminalText(field(entry, 'genre')), bitrate = Number(field(entry, 'bitrate'));
    const id = 'icecast-' + createHash('sha256').update(streamUrl).digest('hex');
    stations.set(streamUrl, {provider: 'playlist', id, name, streamUrl, tags: genre ? [genre] : [],
      codec: codec(field(entry, 'server_type')), bitrate: Number.isFinite(bitrate) && bitrate > 0 ? bitrate : undefined});
  }
  if (!stations.size) throw new Error('Icecast returned no usable streams.');
  return [...stations.values()];
}

export class PublicDirectories {
  private readonly pages = new DiscoverySessions<{offset: number}>(() => 8);
  constructor(private readonly cache = new ProviderCache()) {}

  private async icecast(signal?: AbortSignal): Promise<Station[]> {
    const key = 'icecast-directory-v1';
    const policy = networkPolicy();
    const cached = await abortable(this.cache.getAsync<Station[]>(key, (policy.offline || policy.lowBandwidth ? 168 : 6) * 3600000), signal);
    if (cached) return cached;
    if (policy.offline || policy.lowBandwidth) throw new Error('Icecast needs a cached directory in offline or low-bandwidth mode.');
    const xml = await withExternalResponse(icecastUrl, {timeoutMs: 30000, maxResponseBytes: 20 * 1024 * 1024,
      init: {headers, signal}}, response => {
      if (!response.ok) throw new Error(`Icecast directory failed (${response.status}).`);
      return response.text();
    });
    const stations = await parseIcecast(xml, signal);
    signal?.throwIfAborted();
    await this.cache.setAsync(key, stations).catch(() => undefined);
    return stations;
  }

  async byId(id: string): Promise<Station | null> {
    if (/^icecast-[a-f0-9]{64}$/.test(id)) return (await this.icecast()).find(item => item.id === id) ?? null;
    if (!/^online-[1-9]\d{0,15}$/.test(id)) return null;
    const data = await onlineRequest(new URL(onlineBase + '/' + id.slice(7)));
    const item = onlineStation(z.object({station: z.unknown()}).parse(data).station);
    return item?.id === id ? item : null;
  }

  searchPage(source: 'icecast' | 'online', query: string, options: DiscoveryPageOptions): Promise<DiscoveryPage> {
    const {countryCode, language, minBitrate, codec, signal, cursor, limit = 80} = options;
    const fingerprint = JSON.stringify([source, query, countryCode, language, minBitrate, codec, limit]);
    return this.pages.page(fingerprint, cursor, () => ({offset: 0}), async state => {
      if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('Invalid search limit.');
      if (language || (source === 'icecast' ? countryCode : minBitrate)) throw new Error('This directory lacks those station details. Clear the filters or use Radio Browser.');
      let items: Station[], exhausted: boolean;
      if (source === 'icecast') {
        const all = await this.icecast(signal);
        const words = query.toLowerCase().split(/\s+/);
        const matches = all.filter(item => {
          if (minBitrate && (item.bitrate ?? 0) < minBitrate) return false;
          if (codec && item.codec !== codec.toUpperCase()) return false;
          const text = [item.name, ...item.tags].join(' ').toLowerCase();
          return words.every(word => text.includes(word));
        });
        items = matches.slice(state.offset, state.offset + limit);
        state.offset += items.length;
        exhausted = state.offset >= matches.length;
      } else {
        if (query.length < 2 || query.length > 80) throw new Error('Online Radios searches need 2 to 80 characters.');
        const url = new URL(onlineBase);
        url.searchParams.set('q', query);
        if (countryCode) url.searchParams.set('country', countryCode.toLowerCase());
        // A codec filter runs locally. Fetch a full source page to avoid
        // a long series of tiny requests when only a few rows match.
        url.searchParams.set('limit', String(codec ? 100 : Math.min(limit, 100)));
        url.searchParams.set('offset', String(state.offset));
        const data = onlinePage.parse(await onlineRequest(url, signal));
        items = [];
        for (const [index, row] of data.stations.entries()) {
          const item = onlineStation(row);
          if (!item || (codec && item.codec !== codec.toUpperCase())) continue;
          items.push(item);
          if (items.length === limit && index + 1 < data.stations.length) {
            data.next_offset = state.offset + index + 1;
            break;
          }
        }
        const next = data.next_offset;
        exhausted = next === null || next <= state.offset || next > 30000 || !data.stations.length;
        state.offset = exhausted ? state.offset + data.stations.length : next!;
      }
      return {items, exhausted, sources: [{provider: 'playlist', source, consumed: state.offset, exhausted, status: 'available'}]};
    }, signal);
  }
}
