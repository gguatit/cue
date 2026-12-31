import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { defaults, useSettings } from '../../../stores/settings'
import type { TraceEntry } from '../../../lib/developerTrace'
import { TraceDetail } from './TraceDetail'

const entry = (patch: Partial<TraceEntry> = {}): TraceEntry => ({
  seq: 7,
  timestampMs: 1_700_000_000_000,
  kind: 'generate',
  preset: 'custom',
  model: 'vision-model',
  api: 'chat',
  method: 'POST',
  url: 'https://api.example.com/v1/chat/completions',
  requestHeaders: [
    { name: 'content-type', value: 'application/json' },
    { name: 'authorization', value: '<redacted>' },
  ],
  requestBody: '{"model":"vision-model","messages":[{"content":"KEEP-REQUEST"}]}',
  requestTruncated: false,
  status: 200,
  responseBody: '{"answer":"KEEP-RESPONSE"}',
  responseTruncated: false,
  error: null,
  durationMs: 1234,
  imageIncluded: false,
  ...patch,
})

describe('TraceDetail', () => {
  it('shows metadata, headers, bodies, and copy action', () => {
    useSettings.setState({ ...defaults, language: 'ko' })
    const html = renderToStaticMarkup(<TraceDetail entry={entry()} onCopy={vi.fn()} />)

    expect(html).toContain('트레이스 항목 #7')
    expect(html).toContain('generate')
    expect(html).toContain('custom')
    expect(html).toContain('vision-model')
    expect(html).toContain('POST')
    expect(html).toContain('https://api.example.com/v1/chat/completions')
    expect(html).toContain('200')
    expect(html).toContain('1.23 s')
    expect(html).toContain('content-type: application/json')
    expect(html).toContain('authorization: &lt;redacted&gt;')
    expect(html).toContain('KEEP-REQUEST')
    expect(html).toContain('KEEP-RESPONSE')
    expect(html).toContain('항목 복사')
    expect(html).toContain('select-text')
    expect(html).toContain('spellCheck="false"')
  })

  it('omits the copy button when onCopy is not provided', () => {
    useSettings.setState({ ...defaults, language: 'ko' })
    const html = renderToStaticMarkup(<TraceDetail entry={entry()} />)
    expect(html).not.toContain('항목 복사')
  })

  it('maps error codes and marks truncated bodies', () => {
    useSettings.setState({ ...defaults, language: 'ko' })
    const html = renderToStaticMarkup(
      <TraceDetail
        entry={entry({
          status: 401,
          error: 'http_401',
          requestTruncated: true,
          responseTruncated: true,
          durationMs: 50,
        })}
      />,
    )
    expect(html).toContain('API 키가 유효하지 않습니다')
    expect(html).toContain('50 ms')
    expect(html.match(/잘림/g)?.length).toBe(2)
  })

  it('shows a thumbnail only for included safe data image URLs', () => {
    useSettings.setState({ ...defaults, language: 'ko' })
    const withImage = renderToStaticMarkup(
      <TraceDetail
        entry={entry({
          imageIncluded: true,
          requestBody: '{"image":"data:image/jpeg;base64,AAAA"}',
        })}
      />,
    )
    expect(withImage).toMatch(/<img[^>]+src="data:image\/jpeg;base64,AAAA"/)
    expect(withImage).toContain('alt="캡처 이미지"')
    expect(withImage).toContain('&lt;image omitted&gt;')

    const withoutFlag = renderToStaticMarkup(
      <TraceDetail
        entry={entry({
          imageIncluded: false,
          requestBody: '{"image":"data:image/jpeg;base64,AAAA"}',
        })}
      />,
    )
    expect(withoutFlag).not.toContain('<img')

    const unsafe = renderToStaticMarkup(
      <TraceDetail
        entry={entry({
          imageIncluded: true,
          requestBody: '{"image":"data:image/svg+xml;base64,PHN2Zz4="}',
        })}
      />,
    )
    expect(unsafe).not.toContain('<img')
  })

  it('renders response text as escaped text, never markup or script', () => {
    useSettings.setState({ ...defaults, language: 'ko' })
    const html = renderToStaticMarkup(
      <TraceDetail entry={entry({ responseBody: '<script>alert(1)</script>' })} />,
    )
    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })
})
