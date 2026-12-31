import { describe, expect, it } from 'vitest'
import { fallbackIgnoredByLocalOnly, isLoopbackUrl, needsApiKey } from './localEndpoint'

describe('isLoopbackUrl', () => {
  it('accepts loopback HTTP and HTTPS endpoints', () => {
    expect(isLoopbackUrl('http://127.0.0.1:11434/v1')).toBe(true)
    expect(isLoopbackUrl('http://127.0.0.2:1234/v1')).toBe(true)
    expect(isLoopbackUrl('http://localhost:8000/v1')).toBe(true)
    expect(isLoopbackUrl('https://localhost/v1')).toBe(true)
    expect(isLoopbackUrl('http://[::1]:11434/v1')).toBe(true)
  })

  it('rejects remote and malformed endpoints', () => {
    expect(isLoopbackUrl('https://api.openai.com/v1')).toBe(false)
    expect(isLoopbackUrl('http://192.168.0.5:8000/v1')).toBe(false)
    expect(isLoopbackUrl('127.0.0.1:11434')).toBe(false)
    expect(isLoopbackUrl('')).toBe(false)
  })

  it('only allows an empty API key for custom loopback endpoints', () => {
    expect(needsApiKey('custom', 'http://127.0.0.1:11434/v1')).toBe(false)
    expect(needsApiKey('custom', 'https://api.example.com/v1')).toBe(true)
    expect(needsApiKey('custom', '')).toBe(true)
    expect(needsApiKey('openai', 'http://127.0.0.1:11434/v1')).toBe(true)
    expect(needsApiKey('', '')).toBe(true)
  })

  it('flags only configured non-loopback fallback profiles in local-only mode', () => {
    expect(fallbackIgnoredByLocalOnly(true, 'custom', 'https://api.example.com/v1')).toBe(true)
    expect(fallbackIgnoredByLocalOnly(true, 'openai', 'http://127.0.0.1:11434/v1')).toBe(true)
    expect(fallbackIgnoredByLocalOnly(true, 'custom', 'http://127.0.0.1:11434/v1')).toBe(false)
    expect(fallbackIgnoredByLocalOnly(true, '', '')).toBe(false)
    expect(fallbackIgnoredByLocalOnly(false, 'openai', '')).toBe(false)
  })
})
