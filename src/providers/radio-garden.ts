import {z} from 'zod';
import type {ResolvedStream, SearchOptions, Station} from '../types.js';
import {withExternalResponse} from '../platform/network.js';
import {sanitizeTerminalText} from '../safety.js';

const title = z.object({title: z.string()}).nullish();
const channel = z.object({
  type: z.literal('channel'), url: z.string(), title: z.string().nullish(), subtitle: z.string().nullish(),
  place: title, country: title
});
const hit = z.object({_source: z.object({type: z.string().optional(), code: z.string().optional(), page: z.unknown().optional()}).passthrough()});
const hits = z.array(z.unknown());
const searchSchema = z.object({hits: z.union([hits, z.object({hits})])});

export class RadioGardenProvider {
  readonly id = 'radio-garden' as const;
  readonly label = 'Radio Garden';
  private readonly baseUrl: string;

  constructor(baseUrl = 'https://radio.garden/api') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  async health(): Promise<string> {
    try {
      return await withExternalResponse(`${this.baseUrl}/geo`, {
        timeoutMs: 5000,
        init: {headers: {'User-Agent': 'radiocli/0.1'}}
      }, response => {
        if (response.status === 403) return 'blocked by edge protection';
        return response.ok ? 'online' : `${response.status} ${response.statusText}`;
      });
    } catch (error) {
      return error instanceof Error ? error.message : 'unavailable';
    }
  }

  async search(query: string, options: SearchOptions = {}): Promise<Station[]> {
    options.signal?.throwIfAborted();
    const url = new URL(`${this.baseUrl}/search`);
    url.searchParams.set('q', query);

    const parsed = await withExternalResponse(url, {
      timeoutMs: 9000,
      init: {headers: {'User-Agent': 'radiocli/0.1', Accept: 'application/json'}, signal: options.signal}
    }, async response => {
      if (!response.ok) throw new Error(`${this.label} search failed: ${response.status} ${response.statusText}`);
      return searchSchema.parse(await response.json());
    });
    const rows = Array.isArray(parsed.hits) ? parsed.hits : parsed.hits.hits;
    const stations: Station[] = [];
    for (const row of rows) {
      const result = hit.safeParse(row);
      if (!result.success) continue;
      const source = result.data._source;
      const station = this.station(source.page ?? source, source.code);
      if (station && (!options.countryCode || options.countryCode.toUpperCase() === station.countryCode)) stations.push(station);
    }
    return stations.slice(0, options.limit ?? 30);
  }

  private station(value: unknown, code?: string): Station | null {
    const parsed = channel.safeParse(value);
    if (!parsed.success) return null;
    const page = parsed.data;
    const id = page.url.split(/[?#]/)[0]!.split('/').filter(Boolean).at(-1);
    if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) return null;
    return {
      id, provider: this.id, name: sanitizeTerminalText(page.title) ?? id,
      country: sanitizeTerminalText(page.country?.title ?? page.subtitle),
      countryCode: code && /^[a-z]{2}$/i.test(code) ? code.toUpperCase() : undefined,
      city: sanitizeTerminalText(page.place?.title),
      tags: ['radio garden'],
      streamUrl: `${this.baseUrl}/ara/content/listen/${id}/channel.mp3`
    };
  }

  async byId(id: string): Promise<Station | null> {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return null;
    return withExternalResponse(`${this.baseUrl}/ara/content/channel/${id}`, {
      timeoutMs: 9000, init: {headers: {'User-Agent': 'radiocli/0.1', Accept: 'application/json'}}
    }, async response => {
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`${this.label} lookup failed: ${response.status}`);
      const station = this.station(z.object({data: z.unknown()}).parse(await response.json()).data);
      return station?.id === id ? station : null;
    });
  }

  async resolve(station: Station, options: {signal?: AbortSignal} = {}): Promise<ResolvedStream> {
    options.signal?.throwIfAborted();
    if (station.streamUrl) {
      return {url: station.streamUrl, name: station.name};
    }

    return {
      url: `${this.baseUrl}/ara/content/listen/${encodeURIComponent(station.id)}/channel.mp3`,
      name: station.name
    };
  }
}
