import { useEffect, useState } from 'react'

export interface ReleaseInfo {
  version: string
  setupFile: string
  setupSize: string
  setupSha: string
  setupUrl: string
  portableUrl: string
  releaseTagUrl: string
  releasesUrl: string
}

const GITHUB = 'https://github.com/gguatit/cue'

export const FALLBACK_RELEASE: ReleaseInfo = {
  version: '1.8.1',
  setupFile: 'Cue_1.8.1_x64-setup.exe',
  setupSize: '303,613,220 bytes',
  setupSha: '9C30C2EE57871E78D7739EC12A79909C3220D9CFCD70D3365785FA53379412D0',
  setupUrl: `${GITHUB}/releases/download/v1.8.1/Cue_1.8.1_x64-setup.exe`,
  portableUrl: `${GITHUB}/releases/download/v1.8.1/cue.exe`,
  releaseTagUrl: `${GITHUB}/releases/tag/v1.8.1`,
  releasesUrl: `${GITHUB}/releases/latest`,
}

const CACHE_KEY = 'cue-landing-release-v1'

function isRelease(v: unknown): v is ReleaseInfo {
  const r = v as ReleaseInfo
  return (
    !!r &&
    typeof r === 'object' &&
    /^\d+\.\d+\.\d+$/.test(r.version ?? '') &&
    typeof r.setupFile === 'string' &&
    typeof r.setupSize === 'string' &&
    /^[0-9A-F]{64}$/.test(r.setupSha ?? '') &&
    typeof r.setupUrl === 'string' &&
    r.setupUrl.startsWith(`${GITHUB}/releases/download/`) &&
    typeof r.portableUrl === 'string' &&
    r.portableUrl.startsWith(`${GITHUB}/releases/download/`) &&
    typeof r.releaseTagUrl === 'string' &&
    typeof r.releasesUrl === 'string'
  )
}

function cachedRelease(): ReleaseInfo {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY)
    if (!raw) return FALLBACK_RELEASE
    const parsed: unknown = JSON.parse(raw)
    return isRelease(parsed) ? parsed : FALLBACK_RELEASE
  } catch {
    return FALLBACK_RELEASE
  }
}

export function useRelease(): ReleaseInfo {
  const [release, setRelease] = useState<ReleaseInfo>(cachedRelease)
  useEffect(() => {
    let alive = true
    fetch('/api/release', { cache: 'no-store', headers: { accept: 'application/json' } })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('release'))))
      .then((data: unknown) => {
        if (!alive || !isRelease(data)) return
        setRelease(data)
        try {
          sessionStorage.setItem(CACHE_KEY, JSON.stringify(data))
        } catch {
          // Private mode may reject storage.
        }
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  return release
}
