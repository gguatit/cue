import { describe, expect, it } from 'vitest'
import type { DevTraceSnapshot } from './tauri'
import {
  applyTraceScreenshotSetting,
  buildTraceExport,
  clearTraceSnapshotEntries,
  extractTraceImages,
  filterTraceEntries,
  formatDuration,
  prettyJson,
  safeTraceImage,
  stripTraceImages,
  stripTraceImagesFromEntry,
  type TraceEntry,
} from './developerTrace'

const entry = (patch: Partial<TraceEntry> = {}): TraceEntry => ({
  seq: 1,
  timestampMs: 1_700_000_000_000,
  kind: 'generate',
  preset: 'custom',
  model: 'vision-model',
  api: 'chat',
  method: 'POST',
  url: 'https://api.example.com/v1/chat/completions',
  requestHeaders: [{ name: 'content-type', value: 'application/json' }],
  requestBody: '{"model":"vision-model"}',
  requestTruncated: false,
  status: 200,
  responseBody: '{"ok":true}',
  responseTruncated: false,
  error: null,
  durationMs: 1234,
  imageIncluded: false,
  ...patch,
})

const snapshot = (entries: TraceEntry[]): DevTraceSnapshot => ({
  enabled: true,
  includeScreenshots: false,
  maxEntries: 30,
  totalBytes: 4096,
  entries,
})

describe('filterTraceEntries', () => {
  const entries = [
    entry({
      seq: 3,
      model: 'gpt-vision',
      url: 'https://api.example.com/v1/responses',
      responseBody: '{"answer":"KEEP-ALPHA"}',
      requestHeaders: [{ name: 'x-custom', value: 'HeaderNeedle' }],
      error: 'http_429',
      status: 429,
    }),
    entry({ seq: 2, model: 'claude-model', responseBody: '{"ok":true}', status: 200 }),
    entry({ seq: 1, model: 'local-model', responseBody: null, status: 200, durationMs: 20 }),
  ]

  it('returns all entries in order when no query or filter is set', () => {
    expect(filterTraceEntries(entries, '', 'all').map((e) => e.seq)).toEqual([3, 2, 1])
    expect(filterTraceEntries(entries, '   ', 'all').map((e) => e.seq)).toEqual([3, 2, 1])
  })

  it('filters by query case-insensitively across fields', () => {
    expect(filterTraceEntries(entries, '  CLAUDE ', 'all').map((e) => e.seq)).toEqual([2])
    expect(filterTraceEntries(entries, 'keep-alpha', 'all').map((e) => e.seq)).toEqual([3])
    expect(filterTraceEntries(entries, 'headerneedle', 'all').map((e) => e.seq)).toEqual([3])
    expect(filterTraceEntries(entries, 'responses', 'all').map((e) => e.seq)).toEqual([3])
    expect(filterTraceEntries(entries, '429', 'all').map((e) => e.seq)).toEqual([3])
    expect(filterTraceEntries(entries, 'no-such-value', 'all')).toEqual([])
  })

  it('separates successful and error entries', () => {
    expect(filterTraceEntries(entries, '', 'ok').map((e) => e.seq)).toEqual([2, 1])
    expect(filterTraceEntries(entries, '', 'error').map((e) => e.seq)).toEqual([3])
    expect(filterTraceEntries(entries, 'claude', 'error')).toEqual([])
    expect(filterTraceEntries(entries, 'alpha', 'ok')).toEqual([])
  })

  it('treats a parse error with a 200 status as an error entry', () => {
    const parseError = entry({ seq: 4, status: 200, error: 'parse' })
    expect(filterTraceEntries([parseError], '', 'error').map((e) => e.seq)).toEqual([4])
    expect(filterTraceEntries([parseError], '', 'ok')).toEqual([])
  })
})

describe('stripTraceImages', () => {
  const image = 'data:image/png;base64,QUJDREVGRw=='

  it('removes data uri images from all string fields and clears imageIncluded', () => {
    const original = entry({
      preset: `preset-${image}`,
      model: `model-${image}`,
      api: `api-${image}`,
      url: `https://api.example.com/v1/${image}`,
      requestHeaders: [
        { name: 'content-type', value: 'application/json' },
        { name: 'user-agent', value: `agent-${image}` },
      ],
      requestBody: `{"messages":[{"content":[{"type":"image_url","image_url":{"url":"${image}"},"text":"keep"}]}]}`,
      responseBody: `<html src="${image}">KEEP-RESPONSE</html>`,
      error: `failed ${image}`,
      imageIncluded: true,
    })

    const [stripped] = stripTraceImages([original])
    const serialized = JSON.stringify(stripped)
    expect(serialized).not.toContain('data:image')
    expect(serialized).not.toContain('QUJDREVGRw')
    expect(serialized).not.toContain('preset-data')
    expect(stripped.imageIncluded).toBe(false)
    expect(stripped.preset).toContain('<image omitted>')
    expect(stripped.model).toContain('<image omitted>')
    expect(stripped.api).toContain('<image omitted>')
    expect(stripped.url).toContain('<image omitted>')
    expect(stripped.requestHeaders[1].value).toContain('<image omitted>')
    expect(stripped.requestHeaders[0]).toEqual({
      name: 'content-type',
      value: 'application/json',
    })
    expect(stripped.requestBody).toContain('<image omitted>')
    expect(stripped.requestBody).toContain('keep')
    expect(stripped.responseBody).toContain('<image omitted>')
    expect(stripped.responseBody).toContain('KEEP-RESPONSE')
    expect(stripped.error).toContain('<image omitted>')

    // The source entry must remain untouched.
    expect(original.imageIncluded).toBe(true)
    expect(original.requestHeaders[1].value).toContain('data:image')
    expect(original.requestBody).toContain('QUJDREVGRw')
  })

  it('scrubs truncated non-JSON Anthropic and Google image payloads', () => {
    const truncated = entry({
      requestBody:
        '{"messages":[{"content":[{"type":"image","source":{"type":"base64","media_type":"image/png","data":"RAWTRUNCATED"',
      responseBody:
        '{"candidates":[{"content":{"parts":[{"inline_data":{"mime_type":"image/png","data":"RAWTRUNCGOOGLE"',
      imageIncluded: true,
    })
    const [stripped] = stripTraceImages([truncated])
    const serialized = JSON.stringify(stripped)
    for (const leaked of ['RAWTRUNCATED', 'RAWTRUNCGOOGLE', 'data:image/']) {
      expect(serialized).not.toContain(leaked)
    }
    expect(stripped.requestBody).toContain('<image omitted>')
    expect(stripped.responseBody).toContain('<image omitted>')
    expect(stripped.imageIncluded).toBe(false)
    expect(stripTraceImagesFromEntry(stripped)).toEqual(stripped)
  })

  it('scrubs raw image payloads inside SSE data lines and preserves plain lines', () => {
    const sse = entry({
      responseBody: [
        'event: content_block_delta',
        'data: {"delta":{"source":{"type":"base64","media_type":"image/jpeg","data":"RAWSSEANTHROPIC"},"text":"KEEP-SSE"}}',
        '',
        'data: {"candidates":[{"content":{"parts":[{"inlineData":{"mime_type":"image/png","data":"RAWSSECAMEL"}}]}}]}',
        '',
        'data: {"content":{"parts":[{"inline_data":{"data":"RAWSSESNAKE","text":"KEEP-SNAKE"}}]}}',
        '',
        'data: [DONE]',
      ].join('\n'),
      imageIncluded: true,
    })
    const [stripped] = stripTraceImages([sse])
    const serialized = JSON.stringify(stripped)
    for (const leaked of [
      'RAWSSEANTHROPIC',
      'RAWSSECAMEL',
      'RAWSSESNAKE',
      'data:image/',
    ]) {
      expect(serialized).not.toContain(leaked)
    }
    expect(stripped.responseBody).toContain('event: content_block_delta')
    expect(stripped.responseBody).toContain('KEEP-SSE')
    expect(stripped.responseBody).toContain('KEEP-SNAKE')
    expect(stripped.responseBody).toContain('data: [DONE]')
    expect(stripped.responseBody).toContain('<image omitted>')
    expect(stripped.imageIncluded).toBe(false)
    expect(stripTraceImagesFromEntry(stripped)).toEqual(stripped)
  })

  it('scrubs truncated SSE inline_data image payloads without leaking in exports', () => {
    const truncatedSse = entry({
      seq: 7,
      responseBody:
        'data: {"candidates":[{"content":{"parts":[{"inline_data":{"mime_type":"image/png","data":"RAWGOOGLETRUNC",',
      imageIncluded: true,
    })
    const exported = buildTraceExport(snapshot([truncatedSse]))
    const serialized = JSON.stringify(exported)
    for (const leaked of ['RAWGOOGLETRUNC', 'data:image/']) {
      expect(serialized).not.toContain(leaked)
    }
    expect(exported.entries[0].responseBody).toContain('<image omitted>')
    expect(exported.entries[0].imageIncluded).toBe(false)
  })

  it('keeps non-JSON prose without image markers intact', () => {
    const plain = entry({
      requestBody: 'plain request text',
      responseBody: 'event: message\ndata: {"delta":"hello"}\n\ndata: [DONE]',
    })
    const [stripped] = stripTraceImages([plain])
    expect(stripped.requestBody).toBe('plain request text')
    expect(stripped.responseBody).toBe(plain.responseBody)
  })

  it('handles JSON-escaped data uri prefixes', () => {
    const escaped = entry({
      requestBody: '{"image":"data:image\\/png;base64,ESCAPED"}',
      responseBody: '{"image":"data:image\\u002fpng;base64,UNICODE"}',
      imageIncluded: true,
    })
    const [stripped] = stripTraceImages([escaped])
    const serialized = JSON.stringify(stripped)
    expect(serialized).not.toContain('data:image')
    expect(serialized).not.toContain('ESCAPED')
    expect(serialized).not.toContain('UNICODE')
    expect(stripped.requestBody).toContain('<image omitted>')
    expect(stripped.responseBody).toContain('<image omitted>')
  })

  it('replaces raw base64 in nested image fields and preserves other text', () => {
    const nested = entry({
      requestBody:
        '{"messages":[{"content":[{"type":"image","source":{"type":"base64","media_type":"image/jpeg","data":"RAWANTHROPIC"},"text":"KEEP-USER"}]}]}',
      responseBody:
        '{"candidates":[{"content":{"parts":[{"inline_data":{"mime_type":"image/png","data":"RAWGOOGLE"}},{"inlineData":{"data":"RAWCAMEL"}}]}}]}',
      imageIncluded: true,
    })
    const [stripped] = stripTraceImages([nested])
    const serialized = JSON.stringify(stripped)
    for (const leaked of ['RAWANTHROPIC', 'RAWGOOGLE', 'RAWCAMEL', 'data:image']) {
      expect(serialized).not.toContain(leaked)
    }
    expect(stripped.requestBody).toContain('<image omitted>')
    expect(stripped.requestBody).toContain('KEEP-USER')
    expect(stripped.responseBody).toContain('<image omitted>')
    expect(stripped.imageIncluded).toBe(false)
  })

  it('keeps bodies without images unchanged and strips a single entry copy', () => {
    const plain = entry({
      requestBody: '{\n  "model": "plain"\n}',
      responseBody: 'raw SSE body\n\ndata: [DONE]',
    })
    const stripped = stripTraceImagesFromEntry(plain)
    expect(stripped).toEqual({ ...plain, imageIncluded: false })
    expect(plain).not.toBe(stripped)
    expect(plain.requestHeaders).toEqual(stripped.requestHeaders)
    expect(plain.requestHeaders).not.toBe(stripped.requestHeaders)
  })

  it('replaces multiple images and is idempotent', () => {
    const multi = entry({
      requestBody: `{"a":"${image}","b":"data:image/jpeg;base64,BBBB"}`,
      imageIncluded: true,
    })
    const once = stripTraceImagesFromEntry(multi)
    expect(once.requestBody).not.toContain('data:image')
    expect(once.requestBody).not.toContain('QUJDREVGRw')
    expect(once.requestBody).not.toContain('BBBB')
    expect(stripTraceImagesFromEntry(once)).toEqual(once)
  })
})

describe('applyTraceScreenshotSetting', () => {
  it('strips snapshot images immediately when screenshots are turned off', () => {
    const source = {
      ...snapshot([
        entry({
          imageIncluded: true,
          requestBody: '{"source":{"data":"RAWLOCALIMAGE"}}',
          responseBody: 'data: {"inline_data":{"data":"RAWLOCALGOOGLE"}}',
        }),
      ]),
      includeScreenshots: true,
    }
    const stripped = applyTraceScreenshotSetting(source, false)
    expect(stripped).not.toBeNull()
    expect(stripped?.includeScreenshots).toBe(false)
    expect(stripped?.entries[0].imageIncluded).toBe(false)
    expect(stripped?.entries[0].requestBody).toContain('<image omitted>')
    expect(JSON.stringify(stripped)).not.toContain('RAWLOCALIMAGE')
    expect(JSON.stringify(stripped)).not.toContain('RAWLOCALGOOGLE')
    expect(source.includeScreenshots).toBe(true)
    expect(source.entries[0].imageIncluded).toBe(true)
    expect(JSON.stringify(source)).toContain('RAWLOCALIMAGE')
    expect(applyTraceScreenshotSetting(stripped, false)).toEqual(stripped)
  })

  it('keeps the snapshot when screenshots are turned on and handles null', () => {
    const source = snapshot([
      entry({
        imageIncluded: true,
        requestBody: '{"image":"data:image/png;base64,LOCALON"}',
      }),
    ])
    expect(applyTraceScreenshotSetting(source, true)).toBe(source)
    expect(applyTraceScreenshotSetting(null, true)).toBeNull()
    expect(applyTraceScreenshotSetting(null, false)).toBeNull()
  })
})

describe('clearTraceSnapshotEntries', () => {
  it('empties entries and bytes immediately while preserving options', () => {
    const source = {
      ...snapshot([entry(), entry({ seq: 2, imageIncluded: true })]),
      includeScreenshots: false,
      maxEntries: 12,
    }
    expect(clearTraceSnapshotEntries(source)).toEqual({
      enabled: true,
      includeScreenshots: false,
      maxEntries: 12,
      totalBytes: 0,
      entries: [],
    })
    expect(clearTraceSnapshotEntries(null)).toBeNull()
  })
})

describe('buildTraceExport', () => {
  it('includes metadata and stripped entries without mutating the snapshot', () => {
    const source = snapshot([
      entry({
        requestBody: '{"image":"data:image/png;base64,SECRETBASE64"}',
        imageIncluded: true,
      }),
    ])
    const exported = buildTraceExport(source, new Date('2026-01-02T03:04:05.000Z'))
    expect(exported).toMatchObject({
      format: 'cue-trace',
      version: 1,
      exportedAt: '2026-01-02T03:04:05.000Z',
      enabled: true,
      includeScreenshots: false,
      maxEntries: 30,
      totalBytes: 4096,
    })
    expect(exported.entries).toHaveLength(1)
    expect(exported.entries[0].imageIncluded).toBe(false)
    expect(JSON.stringify(exported)).not.toContain('data:image')
    expect(JSON.stringify(exported)).not.toContain('SECRETBASE64')
    expect(JSON.stringify(source)).toContain('data:image/png;base64,SECRETBASE64')
    expect(source.entries[0].imageIncluded).toBe(true)
  })
})

describe('formatDuration', () => {
  it('formats milliseconds and seconds', () => {
    expect(formatDuration(0)).toBe('0 ms')
    expect(formatDuration(-5)).toBe('0 ms')
    expect(formatDuration(Number.NaN)).toBe('0 ms')
    expect(formatDuration(Number.POSITIVE_INFINITY)).toBe('0 ms')
    expect(formatDuration(0.4)).toBe('0 ms')
    expect(formatDuration(12.4)).toBe('12 ms')
    expect(formatDuration(999)).toBe('999 ms')
    expect(formatDuration(1000)).toBe('1.00 s')
    expect(formatDuration(1234)).toBe('1.23 s')
    expect(formatDuration(65432)).toBe('65.43 s')
  })
})

describe('prettyJson', () => {
  it('pretty prints JSON strings and objects', () => {
    expect(prettyJson('{"b":2,"a":[1,2]}')).toBe('{\n  "b": 2,\n  "a": [\n    1,\n    2\n  ]\n}')
    expect(prettyJson({ a: 1 })).toBe('{\n  "a": 1\n}')
    expect(prettyJson('null')).toBe('null')
    expect(prettyJson(5)).toBe('5')
    expect(prettyJson(null)).toBe('null')
    expect(prettyJson(undefined)).toBe('undefined')
  })

  it('returns non-JSON text unchanged', () => {
    expect(prettyJson('')).toBe('')
    expect(prettyJson('not json')).toBe('not json')
    expect(prettyJson('data: {"partial"')).toBe('data: {"partial"')
    expect(prettyJson('event: message\ndata: {"delta":"hi"}\n\n')).toBe(
      'event: message\ndata: {"delta":"hi"}\n\n',
    )
  })
})

describe('safeTraceImage', () => {
  it('accepts only raster data image URLs', () => {
    expect(safeTraceImage('data:image/jpeg;base64,AAAA')).toBe('data:image/jpeg;base64,AAAA')
    expect(safeTraceImage('data:image/png;base64,ab+/=')).toBe('data:image/png;base64,ab+/=')
    expect(safeTraceImage('DATA:IMAGE/PNG;BASE64,AAAA')).toBe('DATA:IMAGE/PNG;BASE64,AAAA')
    expect(safeTraceImage(' data:image/webp;base64,AAAA ')).toBe('data:image/webp;base64,AAAA')
  })

  it('rejects non-image, svg, empty, and malformed URLs', () => {
    for (const url of [
      '',
      'https://example.com/image.png',
      'javascript:alert(1)',
      'data:text/html;base64,PHNjcmlwdD4=',
      'data:image/svg+xml;base64,PHN2Zz4=',
      'data:image/png;base64,',
      'data:image/png;base64,AAAA" onerror="alert(1)',
      'data:image/png,<svg onload=alert(1)>',
    ]) {
      expect(safeTraceImage(url)).toBeNull()
    }
  })
})

describe('extractTraceImages', () => {
  it('collects safe data image URLs from bodies and unescapes JSON slashes', () => {
    const images = extractTraceImages(
      entry({
        requestBody: '{"image":"data:image/jpeg;base64,AAAA","other":"data:image/png;base64,BBBB"}',
        responseBody:
          '{"escaped":"data:image\\/jpeg;base64,CCCC","unsafe":"data:image/svg+xml;base64,DDDD"}',
      }),
    )
    expect(images).toEqual([
      'data:image/jpeg;base64,AAAA',
      'data:image/png;base64,BBBB',
      'data:image/jpeg;base64,CCCC',
    ])
  })

  it('returns an empty list when there are no images', () => {
    expect(extractTraceImages(entry({ requestBody: 'plain', responseBody: null }))).toEqual([])
  })
})
