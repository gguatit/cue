import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Download,
  Keyboard,
  Languages,
  Layers,
  Monitor,
  MousePointer2,
  ScanLine,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react'
import { LANGUAGES, useSite, type Lang } from './i18n.tsx'
import type { LegalBlock, LegalKind } from './locales/types'
import { useRelease } from './release.ts'
import { useSmoothScroll } from './scrollMotion.ts'
import { useAmbientMotion } from './motion/engine.ts'
import {
  ApertureFieldCanvas,
  CaptureFieldCanvas,
  HeroBackdropCanvas,
  SignalFieldCanvas,
} from './motion/Scenes.tsx'
import './landing.css'

const GITHUB = 'https://github.com/gguatit/cue'
const RELEASES = `${GITHUB}/releases/latest`
const ISSUES = `${GITHUB}/issues`
const LEGAL_DOC = `${GITHUB}/blob/main/docs/LEGAL_RISKS.md`
const ARCH_DOC = `${GITHUB}/blob/main/docs/ARCHITECTURE.md`
const AI_DOC = `${GITHUB}/blob/main/docs/AI_HARNESS.md`
const CHANGELOG = `${GITHUB}/blob/main/docs/CHANGELOG.md`
const SECURITY = `${GITHUB}/blob/main/SECURITY.md`
const LICENSE = `${GITHUB}/blob/main/LICENSE`

function CueMark({
  className = '',
  inverted = false,
}: {
  className?: string
  inverted?: boolean
}) {
  const foreground = inverted ? '#0b0b0b' : '#f4f4f1'
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className={className}>
      <rect width="40" height="40" rx="11" fill={inverted ? '#f4f4f1' : '#0b0b0b'} />
      <path
        d="M29.5 12.8A11.8 11.8 0 1 0 29.5 27.2"
        fill="none"
        stroke={foreground}
        strokeWidth="5.2"
        strokeLinecap="round"
      />
      <circle cx="20" cy="20" r="3.3" fill={foreground} />
    </svg>
  )
}

function usePageMeta(title: string, description: string) {
  useEffect(() => {
    document.title = title
    let meta = document.querySelector('meta[name="description"]')
    if (!meta) {
      meta = document.createElement('meta')
      meta.setAttribute('name', 'description')
      document.head.appendChild(meta)
    }
    meta.setAttribute('content', description)
  }, [title, description])
}

function Reveal({
  children,
  delay = 0,
  className = '',
}: {
  children: ReactNode
  delay?: number
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -36px 0px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      className={`reveal ${visible ? 'is-in' : ''} ${className}`}
      style={{ transitionDelay: `${delay}ms` }}
    >
      {children}
    </div>
  )
}

function HeroMotion() {
  const { c } = useSite()
  return (
    <div className="hero-stage rounded-[26px] border border-white/10">
      <CaptureFieldCanvas className="hero-field-canvas" />
      <span className="hero-corner-label hero-corner-tl">{c.hero.cornerTl}</span>
      <span className="hero-corner-label hero-corner-br">{c.hero.cornerBr}</span>

      <div className="hero-screen">
        <div className="hero-screen-bar">
          <span className="hero-bar-dots">
            <span />
            <span />
            <span />
          </span>
          <span>{c.hero.screenLabel}</span>
        </div>
        <div className="hero-question">
          <span className="hero-q-kicker">{c.hero.questionKicker}</span>
          <p className="hero-q-title">{c.hero.question}</p>
          <div className="hero-options">
            {c.hero.options.map((option, index) => (
              <span key={option} className={index === 1 ? 'hero-option-b' : undefined}>
                {option}
              </span>
            ))}
          </div>
        </div>
        <div className="hero-reticle" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="hero-scan" aria-hidden="true" />
        <div className="hero-pointer" aria-hidden="true">
          <span className="hero-click-ring" />
        </div>
      </div>

      <div className="hero-answer">
        <span className="hero-answer-label">{c.hero.answerLabel}</span>
        <div className="hero-answer-line">
          <span className="hero-answer-value">B</span>
          <span className="hero-answer-sub">{c.hero.answerSub}</span>
        </div>
      </div>

      <div className="hero-status">
        <span>
          {c.hero.tray} <b>B</b>
        </span>
        <span>
          {c.hero.led} <b>··</b>
        </span>
        <span>
          {c.hero.air} <b>{c.hero.ready}</b>
        </span>
      </div>
    </div>
  )
}

function LanguageSelect({ dark = false }: { dark?: boolean }) {
  const { lang, setLang, c } = useSite()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const menuId = useId()
  const activeIndex = Math.max(
    0,
    LANGUAGES.findIndex((item) => item.code === lang),
  )
  const current = LANGUAGES[activeIndex]

  const focusOption = (index: number) => {
    const count = LANGUAGES.length
    optionRefs.current[((index % count) + count) % count]?.focus()
  }

  const choose = (code: Lang) => {
    setLang(code)
    setOpen(false)
    triggerRef.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointer, true)
    document.addEventListener('keydown', onKey)
    const raf = requestAnimationFrame(() => focusOption(activeIndex))
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('pointerdown', onPointer, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, activeIndex])

  return (
    <div
      ref={rootRef}
      className={`lp-lang ${dark ? 'lp-lang-dark' : ''}`}
      data-open={open}
    >
      <button
        ref={triggerRef}
        type="button"
        className={`lp-lang-trigger lp-focus inline-flex h-10 items-center gap-1.5 rounded-full border bg-transparent px-3 text-[12px] outline-none ${
          dark
            ? 'border-white/15 text-white/65 hover:border-white/35'
            : 'border-black/15 text-black/60 hover:border-black/30'
        }`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={c.language.label}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            if (!open) setOpen(true)
            else focusOption(activeIndex + (event.key === 'ArrowDown' ? 1 : -1))
          }
        }}
      >
        <Languages className="h-3.5 w-3.5 opacity-55" strokeWidth={1.6} />
        <span className="lp-lang-current">{current.label}</span>
        <ChevronDown className="lp-lang-chevron h-3.5 w-3.5 opacity-50" strokeWidth={1.8} />
      </button>
      <div
        id={menuId}
        role="menu"
        aria-label={c.language.label}
        aria-hidden={!open}
        className="lp-lang-menu"
        data-open={open}
        data-dark={dark}
      >
        {LANGUAGES.map((item, index) => {
          const selected = item.code === lang
          return (
            <button
              key={item.code}
              ref={(element) => {
                optionRefs.current[index] = element
              }}
              type="button"
              role="menuitemradio"
              aria-checked={selected}
              tabIndex={-1}
              className="lp-lang-opt"
              style={{ '--i': index } as CSSProperties}
              onClick={() => choose(item.code)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  focusOption(index + 1)
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault()
                  focusOption(index - 1)
                } else if (event.key === 'Home') {
                  event.preventDefault()
                  focusOption(0)
                } else if (event.key === 'End') {
                  event.preventDefault()
                  focusOption(LANGUAGES.length - 1)
                } else if (event.key === 'Tab') {
                  setOpen(false)
                }
              }}
            >
              <span className="lp-mono lp-lang-code">
                {item.code === 'zh-CN' ? 'ZH' : item.code.toUpperCase()}
              </span>
              <span className="lp-lang-label">{item.label}</span>
              <Check
                className="lp-lang-check h-3.5 w-3.5"
                strokeWidth={2}
                aria-hidden="true"
              />
            </button>
          )
        })}
      </div>
    </div>
  )
}

const STEP_ICONS = [SlidersHorizontal, MousePointer2, ScanLine, Monitor]

function Header() {
  const { c } = useSite()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    const desktop = window.matchMedia?.('(min-width: 1280px)')
    const onChange = () => {
      if (desktop?.matches) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    desktop?.addEventListener('change', onChange)
    return () => {
      window.removeEventListener('keydown', onKey)
      desktop?.removeEventListener('change', onChange)
    }
  }, [open])

  return (
    <header className="sticky top-0 z-50 border-b border-black/10 bg-[#f4f4f1]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between px-5 md:px-8">
        <a href="/" className="lp-focus flex items-center gap-3 rounded-md" aria-label={c.nav.home}>
          <CueMark className="h-8 w-8" />
          <span className="lp-mono text-[11px] font-medium tracking-[0.18em] text-black/50">
            CUE / WINDOWS
          </span>
        </a>

        <nav className="hidden items-center gap-6 xl:flex" aria-label={c.nav.main}>
          {c.nav.items.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="lp-link-underline text-[13px] text-black/62 transition-colors hover:text-black"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2 xl:flex">
          <LanguageSelect />
          <a
            href={GITHUB}
            target="_blank"
            rel="noopener noreferrer"
            className="lp-focus inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[13px] text-black/60 transition-colors hover:text-black"
          >
            GitHub
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
          <a
            href="#download"
            className="lp-focus inline-flex h-10 items-center gap-1.5 rounded-full bg-[#0b0b0b] px-4 text-[13px] font-medium text-white transition-colors hover:bg-black/85"
          >
            {c.nav.download}
            <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </div>

        <button
          type="button"
          className="lp-focus lp-menu-button inline-flex h-10 w-10 items-center justify-center rounded-full border border-black/15 xl:hidden"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="lp-mobile-menu"
          aria-label={open ? c.nav.closeMenu : c.nav.openMenu}
        >
          <span className="lp-menu-lines" aria-hidden="true">
            <span className="lp-menu-line lp-menu-line-top" />
            <span className="lp-menu-line lp-menu-line-mid" />
            <span className="lp-menu-line lp-menu-line-bot" />
          </span>
        </button>
      </div>

      <div
        id="lp-mobile-menu"
        className="lp-mobile-shell xl:hidden"
        data-open={open}
        aria-hidden={!open}
        inert={!open}
      >
        <div className="lp-mobile-panel">
          <div className="border-t border-black/10 bg-[#f4f4f1] px-5 py-4">
            <nav className="grid gap-1" aria-label={c.nav.mobile}>
            {c.nav.items.map((item, index) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                style={{ '--i': index } as CSSProperties}
                className="lp-mobile-item rounded-lg px-2 py-2.5 text-sm text-black/75 transition-colors hover:bg-black/5"
              >
                {item.label}
              </a>
            ))}
          </nav>
          <div className="lp-mobile-foot mt-3 space-y-2 border-t border-black/10 pt-4">
            <LanguageSelect />
            <div className="grid grid-cols-2 gap-2">
              <a
                href={GITHUB}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-black/15 text-sm"
              >
                GitHub
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
              <a
                href="#download"
                onClick={() => setOpen(false)}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#0b0b0b] text-sm font-medium text-white"
              >
                {c.nav.download}
                <ArrowRight className="h-4 w-4" />
              </a>
            </div>
          </div>
          </div>
        </div>
      </div>
    </header>
  )
}

function WarningBanner() {
  const { c } = useSite()
  return (
    <section aria-label={c.warning.kicker} className="relative z-20 border-b border-white/10 bg-[#0b0b0b] text-[#f4f4f1]">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-2 px-5 py-4 md:flex-row md:items-center md:gap-5 md:px-8">
        <span className="lp-mono inline-flex shrink-0 items-center gap-2 text-[10px] font-medium tracking-[0.16em] text-white/90">
          <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
          {c.warning.kicker}
        </span>
        <p className="min-w-0 flex-1 text-[12px] leading-5 text-white/70">{c.warning.text}</p>
        <a
          href="/legal"
          className="lp-focus inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-white/85 underline decoration-white/25 underline-offset-4 transition-colors hover:text-white"
        >
          {c.warning.link}
          <ArrowRight className="h-3 w-3" />
        </a>
      </div>
    </section>
  )
}

const PROVIDERS = ['OpenCode Go', 'OpenCode Zen', 'OpenAI', 'Google', 'Anthropic', 'Custom', 'Ollama', 'LM Studio']

export default function Landing() {
  const { c } = useSite()
  const release = useRelease()
  useAmbientMotion()
  useSmoothScroll()
  usePageMeta(c.meta.title, c.meta.description.replace('v{version}', `v${release.version}`))
  const [copied, setCopied] = useState(false)
  const downloadTitle = c.download.title1.replace('{version}', release.version)
  const downloadTitle2 = c.download.title2.replace('{version}', release.version)
  const [noteBefore, noteAfter] = c.download.note.split('{portable}')
  const [metaBefore, metaAfter] = c.download.fileMeta.split('{notes}')

  const copyHash = async () => {
    try {
      await navigator.clipboard.writeText(release.setupSha)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard access may be unavailable in some browsers.
    }
  }

  return (
    <div className="landing-root min-h-screen overflow-x-clip">
      <div className="lp-scroll-progress" aria-hidden="true" />
      <Header />
      <WarningBanner />

      <main>
        <section className="relative overflow-hidden">
          <HeroBackdropCanvas className="lp-hero-backdrop" />
          <div className="lp-grid-light lp-mask-fade pointer-events-none absolute inset-0 opacity-60" />
          <div className="relative z-10 mx-auto grid max-w-[1240px] gap-12 px-5 pb-16 pt-14 md:px-8 md:pt-20 lg:grid-cols-[1.02fr_0.98fr] lg:items-center lg:gap-14 lg:pb-24">
            <Reveal>
              <p className="lp-mono text-[10px] font-medium tracking-[0.18em] text-black/50">
                {`WINDOWS 10/11 x64 · v${release.version} · POLYFORM NONCOMMERCIAL 1.0.0`}
              </p>
              <h1 className="mt-6 max-w-[680px] text-[clamp(2.75rem,4.4vw,4.35rem)] font-semibold leading-[1.06] tracking-[-0.065em]">
                {c.hero.title1}
                <br />
                <span className="text-black/35">{c.hero.title2}</span>
              </h1>
              <p className="mt-6 max-w-[540px] text-[15px] leading-7 text-black/62">{c.hero.desc}</p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <a
                  href={release.setupUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="lp-focus group inline-flex h-12 items-center gap-2.5 rounded-full bg-[#0b0b0b] px-6 text-sm font-medium text-white transition-colors hover:bg-black/85"
                >
                  <Download className="h-4 w-4 transition-transform duration-300 group-hover:translate-y-0.5" />
                  {c.hero.download.replace('{version}', release.version)}
                </a>
                <a
                  href={GITHUB}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="lp-focus inline-flex h-12 items-center gap-2 rounded-full border border-black/15 px-5 text-sm font-medium text-black/75 transition-colors hover:border-black/30 hover:text-black"
                >
                  {c.hero.source}
                  <ArrowUpRight className="h-4 w-4" />
                </a>
              </div>

              <p className="mt-5 text-xs leading-5 text-black/48">{c.hero.note}</p>

              <div className="mt-10 grid grid-cols-2 gap-x-5 gap-y-2 border-t border-black/10 pt-5 lp-mono text-[10px] tracking-[0.14em] text-black/45 sm:grid-cols-4">
                {c.hero.badges.map((badge) => (
                  <span key={badge}>{badge}</span>
                ))}
              </div>
            </Reveal>

            <Reveal delay={120}>
              <HeroMotion />
              <p className="mt-3 text-right lp-mono text-[9px] tracking-[0.14em] text-black/38">
                {c.hero.motionCaption}
              </p>
            </Reveal>
          </div>
        </section>

        <section className="relative overflow-hidden border-y border-white/10 bg-[#0b0b0b] text-[#f4f4f1]">
          <SignalFieldCanvas className="lp-stats-signal" />
          <div className="relative z-10 mx-auto grid max-w-[1240px] grid-cols-2 gap-px bg-white/10 md:grid-cols-4">
            {c.stats.map(({ value, label }) => (
              <div key={label} className="bg-[#0b0b0b]/75 px-5 py-6 backdrop-blur-[2px] md:px-8 md:py-7">
                <p className="lp-mono text-2xl font-medium tracking-[-0.04em] md:text-3xl">{value}</p>
                <p className="mt-1 text-xs text-white/45">{label}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="how" className="lp-spot-light scroll-mt-20 border-b border-black/10 bg-[#fbfbfa]">
          <div className="mx-auto max-w-[1240px] px-5 py-16 md:px-8 md:py-24">
            <Reveal>
              <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                <div>
                  <p className="lp-mono text-[10px] tracking-[0.18em] text-black/45">01 / HOW IT WORKS</p>
                  <h2 className="mt-3 text-3xl font-semibold tracking-[-0.05em] md:text-5xl">
                    {c.how.title}
                  </h2>
                </div>
                <p className="max-w-[380px] text-sm leading-6 text-black/55">{c.how.intro}</p>
              </div>
            </Reveal>

            <div className="mt-10 grid gap-px overflow-hidden rounded-2xl border border-black/10 bg-black/10 md:grid-cols-2 lg:grid-cols-4">
              {c.how.steps.map((step, index) => {
                const Icon = STEP_ICONS[index] ?? SlidersHorizontal
                return (
                  <Reveal key={step.no} delay={index * 70} className="bg-[#fbfbfa]">
                    <div className="h-full p-6 md:p-7">
                      <div className="flex items-center justify-between">
                        <span className="lp-mono text-[10px] tracking-[0.16em] text-black/40">{step.no}</span>
                        <Icon className="h-4 w-4 text-black/45" strokeWidth={1.5} />
                      </div>
                      <h3 className="mt-6 text-lg font-semibold tracking-[-0.03em]">{step.title}</h3>
                      <p className="mt-2 text-[13px] leading-6 text-black/55">{step.description}</p>
                    </div>
                  </Reveal>
                )
              })}
            </div>
            <p className="mt-4 text-xs text-black/40">{c.how.note}</p>
          </div>
        </section>

        <section id="features" className="lp-spot-light relative scroll-mt-20 border-b border-black/10 bg-[#f4f4f1]">
          <ApertureFieldCanvas dark={false} className="lp-features-aperture" />
          <div className="lp-grid-light lp-mask-fade pointer-events-none absolute inset-0 opacity-70" />
          <div className="relative mx-auto max-w-[1240px] px-5 py-16 md:px-8 md:py-24">
            <Reveal>
              <p className="lp-mono text-[10px] tracking-[0.18em] text-black/45">02 / CAPABILITIES</p>
              <div className="mt-3 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                <h2 className="max-w-[620px] text-3xl font-semibold tracking-[-0.05em] md:text-5xl">
                  {c.features.title}
                </h2>
                <p className="max-w-[340px] text-sm leading-6 text-black/55">{c.features.intro}</p>
              </div>
            </Reveal>

            <div className="mt-10 grid gap-4 md:grid-cols-12">
              <Reveal className="md:col-span-7">
                <article className="lp-card-lift flex h-full flex-col overflow-hidden rounded-2xl border border-black/10 bg-[#fbfbfa] p-6 md:p-8">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="lp-mono text-[10px] tracking-[0.16em] text-black/40">CAPTURE</p>
                      <h3 className="mt-3 text-2xl font-semibold tracking-[-0.04em]">{c.features.captureTitle}</h3>
                    </div>
                    <ScanLine className="h-5 w-5 text-black/45" strokeWidth={1.5} />
                  </div>
                  <p className="mt-3 max-w-[480px] text-sm leading-6 text-black/55">{c.features.captureDesc}</p>
                  <div className="relative mt-7 h-[150px] overflow-hidden rounded-xl border border-black/10 bg-[#f4f4f1]">
                    <div className="lp-grid-light absolute inset-0 opacity-80" />
                    <div className="absolute left-[14%] top-[18%] h-[64%] w-[58%] rounded-lg border border-black/15 bg-[#fbfbfa] p-4">
                      <div className="h-2 w-1/3 rounded-full bg-black/10" />
                      <div className="mt-3 h-2 w-3/4 rounded-full bg-black/20" />
                      <div className="mt-2 h-2 w-1/2 rounded-full bg-black/10" />
                    </div>
                    <div className="absolute left-[20%] top-[30%] h-[42%] w-[40%] rounded-md border border-black/45">
                      <span className="absolute -left-px -top-px h-3 w-3 border-l-2 border-t-2 border-black" />
                      <span className="absolute -right-px -top-px h-3 w-3 border-r-2 border-t-2 border-black" />
                      <span className="absolute -bottom-px -left-px h-3 w-3 border-b-2 border-l-2 border-black" />
                      <span className="absolute -bottom-px -right-px h-3 w-3 border-b-2 border-r-2 border-black" />
                    </div>
                    <MousePointer2 className="absolute left-[58%] top-[57%] h-5 w-5 fill-[#f4f4f1] text-black" strokeWidth={1.6} />
                    <span className="lp-mono absolute bottom-3 right-3 text-[9px] tracking-[0.12em] text-black/40">
                      CURSOR MONITOR · CROP OPTIONAL
                    </span>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 lp-mono text-[10px] tracking-[0.08em] text-black/40">
                    <span>PREDICTIVE CAPTURE (LAB)</span>
                    <span>DUPLICATE GUARD</span>
                    <span>COMMON 2024+</span>
                  </div>
                </article>
              </Reveal>

              <Reveal delay={80} className="md:col-span-5">
                <article className="lp-card-lift flex h-full flex-col rounded-2xl border border-black/10 bg-[#fbfbfa] p-6 md:p-8">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="lp-mono text-[10px] tracking-[0.16em] text-black/40">DISPLAY</p>
                      <h3 className="mt-3 text-2xl font-semibold tracking-[-0.04em]">{c.features.displayTitle}</h3>
                    </div>
                    <Layers className="h-5 w-5 text-black/45" strokeWidth={1.5} />
                  </div>
                  <ul className="mt-5 divide-y divide-black/8 border-t border-black/10">
                    {c.features.displayItems.map(([name, desc], i) => (
                      <li key={name} className="flex gap-3 py-3">
                        <span className="lp-mono mt-0.5 w-5 text-[10px] text-black/35">0{i + 1}</span>
                        <div>
                          <p className="text-sm font-medium">{name}</p>
                          <p className="mt-0.5 text-xs leading-5 text-black/48">{desc}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </article>
              </Reveal>

              <Reveal className="md:col-span-5">
                <article className="lp-card-lift flex h-full flex-col rounded-2xl border border-black/10 bg-[#fbfbfa] p-6 md:p-8">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="lp-mono text-[10px] tracking-[0.16em] text-black/40">AI ENGINE</p>
                      <h3 className="mt-3 text-2xl font-semibold tracking-[-0.04em]">{c.features.aiTitle}</h3>
                    </div>
                    <Code2 className="h-5 w-5 text-black/45" strokeWidth={1.5} />
                  </div>
                  <p className="mt-3 text-sm leading-6 text-black/55">{c.features.aiDesc}</p>
                  <div className="mt-5 flex flex-wrap gap-2">
                    {PROVIDERS.map((provider) => (
                      <span
                        key={provider}
                        className="lp-mono rounded-full border border-black/10 bg-[#f4f4f1] px-2.5 py-1 text-[10px] text-black/55"
                      >
                        {provider}
                      </span>
                    ))}
                  </div>
                  <div className="mt-auto grid grid-cols-2 gap-x-4 gap-y-2 border-t border-black/10 pt-5 text-xs text-black/55">
                    {c.features.aiBullets.map((item) => (
                      <span key={item}>{item}</span>
                    ))}
                  </div>
                </article>
              </Reveal>

              <Reveal delay={80} className="md:col-span-7">
                <article className="lp-card-lift flex h-full flex-col rounded-2xl border border-black/10 bg-[#fbfbfa] p-6 md:p-8">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="lp-mono text-[10px] tracking-[0.16em] text-black/40">QUIET &amp; PROTECTION</p>
                      <h3 className="mt-3 text-2xl font-semibold tracking-[-0.04em]">{c.features.quietTitle}</h3>
                    </div>
                    <ShieldCheck className="h-5 w-5 text-black/45" strokeWidth={1.5} />
                  </div>
                  <div className="mt-6 grid gap-px overflow-hidden rounded-xl border border-black/10 bg-black/10 sm:grid-cols-2">
                    {c.features.quietItems.map(([title, desc]) => (
                      <div key={title} className="bg-[#fbfbfa] p-4">
                        <p className="text-sm font-medium">{title}</p>
                        <p className="mt-1 text-xs leading-5 text-black/48">{desc}</p>
                      </div>
                    ))}
                  </div>
                  <p className="mt-4 text-xs leading-5 text-black/42">{c.features.quietNote}</p>
                </article>
              </Reveal>

              <Reveal className="md:col-span-4">
                <article className="lp-card-lift flex h-full flex-col rounded-2xl border border-black/10 bg-[#fbfbfa] p-6 md:p-8">
                  <p className="lp-mono text-[10px] tracking-[0.16em] text-black/40">CUE AIR · LAB</p>
                  <h3 className="mt-3 text-2xl font-semibold tracking-[-0.04em]">{c.features.airTitle}</h3>
                  <p className="mt-3 text-sm leading-6 text-black/55">{c.features.airDesc}</p>
                  <div className="mt-6 flex items-center gap-4">
                    <div className="flex h-[132px] w-[72px] shrink-0 items-center justify-center rounded-[18px] border border-black/15 bg-[#f4f4f1] p-2">
                      <div className="grid h-full w-full grid-cols-5 gap-1 rounded-[10px] border border-black/10 bg-white p-2">
                        {Array.from({ length: 25 }, (_, i) => (
                          <span
                            key={i}
                            className={`rounded-[2px] ${[0, 1, 4, 5, 6, 8, 11, 12, 14, 17, 19, 20, 22, 23, 24].includes(i) ? 'bg-black' : 'bg-black/8'}`}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="min-w-0 space-y-2 text-xs text-black/55">
                      <p className="lp-mono text-[10px] tracking-[0.12em] text-black/35">SCAN · VIEW · DONE</p>
                      {c.features.airLines.map((line, index) => (
                        <p key={line} className={index === 2 ? 'text-black/38' : undefined}>
                          {line}
                        </p>
                      ))}
                    </div>
                  </div>
                </article>
              </Reveal>

              <Reveal delay={60} className="md:col-span-4">
                <article className="lp-card-lift flex h-full flex-col rounded-2xl border border-black/10 bg-[#fbfbfa] p-6 md:p-8">
                  <p className="lp-mono text-[10px] tracking-[0.16em] text-black/40">PERSONALIZE</p>
                  <h3 className="mt-3 text-2xl font-semibold tracking-[-0.04em]">{c.features.personalizeTitle}</h3>
                  <div className="mt-5 space-y-3">
                    {c.features.personalizeItems.map(([title, desc]) => (
                      <div key={title} className="border-t border-black/8 pt-3">
                        <p className="text-sm font-medium">{title}</p>
                        <p className="mt-0.5 text-xs leading-5 text-black/48">{desc}</p>
                      </div>
                    ))}
                  </div>
                  <Languages className="mt-auto ml-auto h-5 w-5 text-black/30" strokeWidth={1.5} />
                </article>
              </Reveal>

              <Reveal delay={120} className="md:col-span-4">
                <article className="lp-card-lift flex h-full flex-col rounded-2xl border border-black/10 bg-[#fbfbfa] p-6 md:p-8">
                  <p className="lp-mono text-[10px] tracking-[0.16em] text-black/40">LOCAL DATA</p>
                  <h3 className="mt-3 text-2xl font-semibold tracking-[-0.04em]">{c.features.localTitle}</h3>
                  <p className="mt-3 text-sm leading-6 text-black/55">{c.features.localDesc}</p>
                  <div className="mt-auto space-y-2 border-t border-black/10 pt-5 lp-mono text-[10px] tracking-[0.06em] text-black/50">
                    <p>PROFILES → JSON BACKUP · NO KEYS</p>
                    <p>API KEY → WINDOWS CREDENTIAL MANAGER</p>
                    <p>HISTORY → LOCAL STORAGE</p>
                  </div>
                </article>
              </Reveal>
            </div>
          </div>
        </section>

        <section id="honest" className="lp-spot-dark relative scroll-mt-20 overflow-hidden bg-[#0b0b0b] text-[#f4f4f1]">
          <ApertureFieldCanvas className="lp-honest-aperture" />
          <div className="lp-section-shade lp-section-shade-dark" />
          <div className="lp-grid pointer-events-none absolute inset-0 opacity-30" />
          <div className="relative z-10 mx-auto max-w-[1240px] px-5 py-16 md:px-8 md:py-24">
            <Reveal>
              <p className="lp-mono text-[10px] tracking-[0.18em] text-white/45">03 / HONEST NOTES</p>
              <h2 className="mt-3 max-w-[760px] text-3xl font-semibold tracking-[-0.05em] md:text-5xl">
                {c.honest.title1}
                <br />
                <span className="text-white/35">{c.honest.title2}</span>
              </h2>
            </Reveal>

            <div className="mt-12 grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
              <div className="divide-y divide-white/12 border-y border-white/12">
                {c.honest.items.map(([title, desc], index) => {
                  const no = String(index + 1).padStart(2, '0')
                  return (
                    <Reveal key={no}>
                      <div className="grid gap-3 py-5 sm:grid-cols-[48px_0.8fr_1.2fr] sm:gap-6">
                        <span className="lp-mono text-[10px] tracking-[0.14em] text-white/35">{no}</span>
                        <h3 className="text-[15px] font-medium tracking-[-0.02em]">{title}</h3>
                        <p className="text-[13px] leading-6 text-white/50">{desc}</p>
                      </div>
                    </Reveal>
                  )
                })}
              </div>

              <Reveal delay={100}>
                <aside className="sticky top-24 rounded-2xl border border-white/15 bg-white/[0.045] p-6 md:p-8">
                  <p className="lp-mono text-[10px] tracking-[0.16em] text-white/40">IMPORTANT</p>
                  <p className="mt-5 text-2xl font-semibold leading-tight tracking-[-0.04em]">{c.honest.asideTitle}</p>
                  <p className="mt-4 text-sm leading-6 text-white/55">{c.honest.asideDesc}</p>
                  <div className="mt-7 flex flex-col gap-2">
                    <a
                      href="/legal"
                      className="lp-focus inline-flex h-11 items-center justify-between rounded-full bg-[#f4f4f1] px-5 text-sm font-medium text-[#0b0b0b] transition-colors hover:bg-white"
                    >
                      {c.honest.legalBtn}
                      <ArrowRight className="h-4 w-4" />
                    </a>
                    <a
                      href={LEGAL_DOC}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="lp-focus inline-flex h-11 items-center justify-between rounded-full border border-white/15 px-5 text-sm text-white/70 transition-colors hover:border-white/35 hover:text-white"
                    >
                      {c.honest.docBtn}
                      <ArrowUpRight className="h-4 w-4" />
                    </a>
                  </div>
                  <p className="mt-5 text-[11px] leading-5 text-white/35">{c.honest.asideNote}</p>
                </aside>
              </Reveal>
            </div>
          </div>
        </section>

        <section id="privacy" className="lp-spot-light scroll-mt-20 border-b border-black/10 bg-[#fbfbfa]">
          <div className="mx-auto max-w-[1240px] px-5 py-16 md:px-8 md:py-24">
            <div className="grid gap-12 lg:grid-cols-[0.95fr_1.05fr] lg:items-center lg:gap-16">
              <Reveal>
                <p className="lp-mono text-[10px] tracking-[0.18em] text-black/45">04 / LOCAL FIRST</p>
                <h2 className="mt-3 text-3xl font-semibold tracking-[-0.05em] md:text-5xl">
                  {c.privacy.title1}
                  <br />
                  <span className="text-black/35">{c.privacy.title2}</span>
                </h2>
                <p className="mt-5 max-w-[500px] text-sm leading-7 text-black/55">{c.privacy.desc}</p>
                <ul className="mt-7 space-y-3 text-sm text-black/62">
                  {c.privacy.bullets.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-black/45" strokeWidth={1.8} />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <a
                  href="/privacy"
                  className="lp-link-underline mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-black"
                >
                  {c.privacy.link}
                  <ArrowRight className="h-3.5 w-3.5" />
                </a>
              </Reveal>

              <Reveal delay={100}>
                <div className="relative overflow-hidden rounded-[24px] border border-white/10 bg-[#0b0b0b] p-6 text-[#f4f4f1] md:p-8">
                  <div className="relative z-10">
                    <div className="flex items-center justify-between">
                      <span className="lp-mono text-[10px] tracking-[0.16em] text-white/45">DATA FLOW</span>
                      <span className="lp-mono text-[9px] tracking-[0.12em] text-white/35">NO CUE CLOUD</span>
                    </div>
                    <div className="mt-6 space-y-2">
                      {c.privacy.flow.map(([no, title, tag], index) => (
                        <div key={no}>
                          <div
                            className={`flex items-center justify-between gap-4 rounded-xl border px-4 py-4 ${
                              index === 1
                                ? 'border-[#f4f4f1] bg-[#f4f4f1] text-[#0b0b0b]'
                                : 'border-white/12 bg-white/[0.045] text-[#f4f4f1]'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <span className={`lp-mono text-[10px] ${index === 1 ? 'text-black/45' : 'text-white/45'}`}>
                                {no}
                              </span>
                              <span className="text-sm font-medium">{title}</span>
                            </div>
                            <span className={`lp-mono hidden text-right text-[9px] tracking-[0.08em] sm:block ${index === 1 ? 'text-black/55' : 'text-white/55'}`}>
                              {tag}
                            </span>
                          </div>
                          {index < 3 && <div className="mx-auto h-4 w-px bg-white/18" />}
                        </div>
                      ))}
                    </div>
                    <div className="mt-6 grid gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10 sm:grid-cols-2">
                      {c.privacy.table.map(([label, value]) => (
                        <div key={label} className="bg-[#0b0b0b]/80 px-4 py-3">
                          <p className="lp-mono text-[9px] tracking-[0.14em] text-white/40">{label}</p>
                          <p className="mt-1 text-xs text-white/68">{value}</p>
                        </div>
                      ))}
                    </div>
                    <p className="mt-4 text-[11px] leading-5 text-white/42">{c.privacy.airNote}</p>
                  </div>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        <section id="compat" className="lp-spot-light scroll-mt-20 border-b border-black/10 bg-[#f4f4f1]">
          <div className="mx-auto max-w-[1240px] px-5 py-16 md:px-8 md:py-24">
            <Reveal>
              <p className="lp-mono text-[10px] tracking-[0.18em] text-black/45">05 / SPECS &amp; PROVIDERS</p>
              <div className="mt-3 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                <h2 className="text-3xl font-semibold tracking-[-0.05em] md:text-5xl">{c.compat.title}</h2>
                <p className="max-w-[360px] text-sm leading-6 text-black/55">{c.compat.intro}</p>
              </div>
            </Reveal>

            <Reveal delay={80}>
              <div className="mt-10 overflow-hidden rounded-2xl border border-black/10 bg-[#fbfbfa]">
                <dl className="divide-y divide-black/8">
                  {c.compat.rows.map(([label, value]) => (
                    <div key={label} className="grid gap-1 px-5 py-4 sm:grid-cols-[180px_1fr] sm:gap-6 md:px-7">
                      <dt className="lp-mono text-[10px] tracking-[0.12em] text-black/40 sm:pt-0.5">{label}</dt>
                      <dd className="text-sm leading-6 text-black/70">{value.replace('{version}', release.version)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </Reveal>

            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-black/45">
              <a href={ARCH_DOC} target="_blank" rel="noopener noreferrer" className="lp-link-underline">
                {c.compat.links[0]}
              </a>
              <a href={AI_DOC} target="_blank" rel="noopener noreferrer" className="lp-link-underline">
                {c.compat.links[1]}
              </a>
              <a href={`${GITHUB}/blob/main/docs/PROVIDER_COMPATIBILITY.md`} target="_blank" rel="noopener noreferrer" className="lp-link-underline">
                {c.compat.links[2]}
              </a>
            </div>
          </div>
        </section>

        <section id="download" className="lp-spot-dark relative scroll-mt-20 overflow-hidden bg-[#0b0b0b] text-[#f4f4f1]">
          <SignalFieldCanvas className="lp-download-signal" />
          <div className="lp-section-shade lp-section-shade-dark" />
          <div className="lp-grid pointer-events-none absolute inset-0 opacity-25" />
          <div className="relative z-10 mx-auto max-w-[1240px] px-5 py-16 md:px-8 md:py-24">
            <div className="grid gap-10 lg:grid-cols-[1.08fr_0.92fr] lg:gap-16">
              <Reveal>
                <p className="lp-mono text-[10px] tracking-[0.18em] text-white/45">06 / DOWNLOAD</p>
                <h2 className="mt-3 text-3xl font-semibold tracking-[-0.05em] md:text-5xl">
                  {downloadTitle}
                  <br />
                  {downloadTitle2}
                </h2>
                <p className="mt-5 max-w-[520px] text-sm leading-7 text-white/55">{c.download.desc}</p>

                <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                  <a
                    href={release.setupUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="lp-focus group inline-flex h-13 items-center justify-center gap-2.5 rounded-full bg-[#f4f4f1] px-6 text-sm font-semibold text-[#0b0b0b] transition-colors hover:bg-white"
                  >
                    <Download className="h-4 w-4 transition-transform duration-300 group-hover:translate-y-0.5" />
                    {c.download.getButton.replace('{file}', release.setupFile)}
                  </a>
                  <a
                    href={RELEASES}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="lp-focus inline-flex h-13 items-center justify-center gap-2 rounded-full border border-white/18 px-5 text-sm text-white/75 transition-colors hover:border-white/40 hover:text-white"
                  >
                    {c.download.allReleases}
                    <ArrowUpRight className="h-4 w-4" />
                  </a>
                </div>
                <p className="mt-5 text-xs text-white/38">
                  {noteBefore}
                  <a href={release.portableUrl} target="_blank" rel="noopener noreferrer" className="lp-link-underline text-white/60">
                    {c.download.portable}
                  </a>
                  {noteAfter}
                </p>

                <div className="mt-10 rounded-2xl border border-white/12 bg-white/[0.035] p-5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="lp-mono text-[10px] tracking-[0.14em] text-white/40">SHA-256</p>
                      <p className="mt-1 break-all lp-mono text-[11px] leading-5 text-white/65">{release.setupSha}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyHash()}
                      className="lp-focus inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/15 px-3 text-xs text-white/65 transition-colors hover:border-white/35 hover:text-white"
                      aria-label={c.download.copyAria}
                    >
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? c.download.copied : c.download.copy}
                    </button>
                  </div>
                  <p className="mt-3 text-[11px] text-white/35">
                    {metaBefore.replace('{size}', release.setupSize).replace('{version}', release.version)}
                    <a href={release.releaseTagUrl} target="_blank" rel="noopener noreferrer" className="lp-link-underline text-white/55">
                      {c.download.releaseNotes}
                    </a>
                    {metaAfter}
                  </p>
                </div>
              </Reveal>

              <Reveal delay={100}>
                <div className="rounded-2xl border border-white/12 bg-white/[0.035] p-6 md:p-8">
                  <p className="lp-mono text-[10px] tracking-[0.16em] text-white/40">QUICK START</p>
                  <h3 className="mt-3 text-xl font-semibold tracking-[-0.03em]">{c.download.quickTitle}</h3>
                  <ol className="mt-5 space-y-4">
                    {c.download.quickSteps.map(([title, desc], index) => {
                      const no = String(index + 1)
                      return (
                      <li key={no} className="flex gap-3.5">
                        <span className="lp-mono flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/18 text-[10px] text-white/55">
                          {no}
                        </span>
                        <div>
                          <p className="text-sm font-medium">{title}</p>
                          <p className="mt-0.5 text-xs leading-5 text-white/45">{desc}</p>
                        </div>
                      </li>
                      )
                    })}
                  </ol>
                  <div className="mt-6 flex items-start gap-2.5 border-t border-white/10 pt-5 text-[11px] leading-5 text-white/38">
                    <Keyboard className="mt-0.5 h-4 w-4 shrink-0 text-white/35" />
                    <span>{c.download.shortcutNote}</span>
                  </div>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        <section id="faq" className="lp-spot-light scroll-mt-20 bg-[#f4f4f1]">
          <div className="mx-auto max-w-[920px] px-5 py-16 md:px-8 md:py-24">
            <Reveal>
              <p className="lp-mono text-[10px] tracking-[0.18em] text-black/45">07 / FAQ</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-[-0.05em] md:text-5xl">{c.faq.title}</h2>
            </Reveal>
            <div className="mt-9 border-t border-black/10">
              {c.faq.items.map(([question, answer], index) => (
                <Reveal key={question} delay={index * 35}>
                  <details className="group border-b border-black/10 py-5">
                    <summary className="lp-focus flex cursor-pointer list-none items-start justify-between gap-5 rounded-md text-[15px] font-medium tracking-[-0.02em]">
                      <span>{question}</span>
                      <span className="lp-faq-icon mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center text-lg font-light leading-none text-black/45">
                        +
                      </span>
                    </summary>
                    <p className="mt-3 max-w-[780px] pr-4 text-[13px] leading-6 text-black/55">{answer}</p>
                  </details>
                </Reveal>
              ))}
            </div>
            <p className="mt-8 text-sm text-black/50">
              {c.faq.moreBefore}
              <a href={ISSUES} target="_blank" rel="noopener noreferrer" className="lp-link-underline font-medium text-black">
                GitHub Issues
              </a>
              {c.faq.moreAfter}
            </p>
          </div>
        </section>
      </main>

      <footer className="lp-spot-dark relative overflow-hidden border-t border-white/10 bg-[#0b0b0b] text-[#f4f4f1]">
        <div className="relative z-10 mx-auto max-w-[1240px] px-5 py-12 md:px-8 md:py-16">
          <div className="grid gap-10 md:grid-cols-[1.2fr_0.8fr_0.8fr_0.8fr]">
            <div>
              <a href="/" className="inline-flex items-center gap-3">
                <CueMark className="h-9 w-9" />
                <span className="text-lg font-semibold tracking-[-0.03em]">Cue</span>
              </a>
              <p className="mt-4 max-w-[300px] text-sm leading-6 text-white/45">{c.footer.tagline}</p>
              <p className="mt-5 lp-mono text-[9px] tracking-[0.12em] text-white/30">
                {`WINDOWS 10/11 x64 · POLYFORM NONCOMMERCIAL 1.0.0 · v${release.version}`}
              </p>
            </div>
            <div>
              <p className="lp-mono text-[10px] tracking-[0.16em] text-white/35">PRODUCT</p>
              <ul className="mt-4 space-y-2.5 text-sm text-white/55">
                <li><a href="#download" className="lp-link-underline">{c.footer.download}</a></li>
                <li><a href="https://cue-lab.neikos.kr" className="lp-link-underline">{c.footer.testLab}</a></li>
                <li><a href={RELEASES} target="_blank" rel="noopener noreferrer" className="lp-link-underline">{c.footer.releases}</a></li>
                <li><a href={GITHUB} target="_blank" rel="noopener noreferrer" className="lp-link-underline">{c.footer.source}</a></li>
              </ul>
            </div>
            <div>
              <p className="lp-mono text-[10px] tracking-[0.16em] text-white/35">DOCS</p>
              <ul className="mt-4 space-y-2.5 text-sm text-white/55">
                <li><a href={GITHUB} target="_blank" rel="noopener noreferrer" className="lp-link-underline">{c.footer.readme}</a></li>
                <li><a href={ARCH_DOC} target="_blank" rel="noopener noreferrer" className="lp-link-underline">{c.footer.architecture}</a></li>
                <li><a href={AI_DOC} target="_blank" rel="noopener noreferrer" className="lp-link-underline">{c.footer.aiHarness}</a></li>
                <li><a href={CHANGELOG} target="_blank" rel="noopener noreferrer" className="lp-link-underline">{c.footer.changelog}</a></li>
              </ul>
            </div>
            <div>
              <p className="lp-mono text-[10px] tracking-[0.16em] text-white/35">LEGAL</p>
              <ul className="mt-4 space-y-2.5 text-sm text-white/55">
                <li><a href="/privacy" className="lp-link-underline">{c.footer.privacy}</a></li>
                <li><a href="/terms" className="lp-link-underline">{c.footer.terms}</a></li>
                <li><a href="/legal" className="lp-link-underline">{c.footer.legalRisk}</a></li>
                <li><a href={SECURITY} target="_blank" rel="noopener noreferrer" className="lp-link-underline">{c.footer.security}</a></li>
              </ul>
            </div>
          </div>
          <div className="mt-12 flex flex-col gap-3 border-t border-white/10 pt-6 text-[11px] text-white/35 md:flex-row md:items-center md:justify-between">
            <p>{c.footer.copyright}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <a href={LICENSE} target="_blank" rel="noopener noreferrer" className="lp-link-underline">License</a>
              <a href={ISSUES} target="_blank" rel="noopener noreferrer" className="lp-link-underline">Issues</a>
              <span>{c.footer.noCookies}</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}

function InlineText({ text }: { text: string }) {
  const parts = text.split(/(\{issues\}|\{legalDoc\})/)
  return (
    <>
      {parts.map((part, index) => {
        if (part === '{issues}') {
          return (
            <a
              key={index}
              href={ISSUES}
              target="_blank"
              rel="noopener noreferrer"
              className="lp-link-underline font-medium text-black"
            >
              GitHub Issues
            </a>
          )
        }
        if (part === '{legalDoc}') {
          return (
            <a
              key={index}
              href={LEGAL_DOC}
              target="_blank"
              rel="noopener noreferrer"
              className="lp-link-underline font-medium text-black"
            >
              docs/LEGAL_RISKS.md
            </a>
          )
        }
        return <span key={index}>{part}</span>
      })}
    </>
  )
}

function LegalBlockView({ block }: { block: LegalBlock }) {
  if (block.kind === 'p') {
    return (
      <p className={block.note ? 'text-xs text-black/40' : undefined}>
        <InlineText text={block.text} />
      </p>
    )
  }
  if (block.kind === 'ul') {
    return (
      <ul className="list-disc space-y-2 pl-5">
        {block.items.map((item, index) => (
          <li key={index}>
            {typeof item === 'string' ? (
              <InlineText text={item} />
            ) : (
              <>
                <strong>{item.strong}</strong> <InlineText text={item.text} />
              </>
            )}
          </li>
        ))}
      </ul>
    )
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-black/10">
      <table className="w-full min-w-[560px] text-left text-xs">
        <thead className="bg-black/[0.04] lp-mono text-[10px] tracking-[0.08em] text-black/50">
          <tr>
            <th className="px-4 py-3 font-medium">{block.head[0]}</th>
            <th className="px-4 py-3 font-medium">{block.head[1]}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-black/8">
          {block.rows.map(([exam, sanction]) => (
            <tr key={exam}>
              <td className="px-4 py-3 font-medium text-black/75">{exam}</td>
              <td className="px-4 py-3 leading-5 text-black/55">{sanction}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function LegalShell({ kind, children }: { kind: LegalKind; children: ReactNode }) {
  const { c } = useSite()
  useAmbientMotion()
  const title = c.legal.titles[kind]
  usePageMeta(`${title} — Cue`, c.meta.legalDescription.replace('{title}', title))
  return (
    <div className="landing-root min-h-screen">
      <header className="border-b border-black/10">
        <div className="mx-auto flex h-16 max-w-[980px] items-center justify-between gap-3 px-5 md:px-8">
          <a href="/" className="lp-focus flex items-center gap-3 rounded-md">
            <CueMark className="h-8 w-8" />
            <span className="lp-mono text-[11px] font-medium tracking-[0.18em] text-black/50">CUE / LEGAL</span>
          </a>
          <nav className="flex flex-wrap items-center justify-end gap-3 text-xs text-black/50 sm:gap-4">
            <a href="/privacy" className={kind === 'privacy' ? 'font-medium text-black' : 'lp-link-underline'}>
              {c.legal.nav.privacy}
            </a>
            <a href="/terms" className={kind === 'terms' ? 'font-medium text-black' : 'lp-link-underline'}>
              {c.legal.nav.terms}
            </a>
            <a href="/legal" className={kind === 'legal' ? 'font-medium text-black' : 'lp-link-underline'}>
              {c.legal.nav.legal}
            </a>
            <LanguageSelect />
          </nav>
        </div>
      </header>
      <WarningBanner />
      <main className="mx-auto max-w-[820px] px-5 py-12 md:px-8 md:py-16">
        <a href="/" className="lp-link-underline inline-flex items-center gap-1.5 text-xs text-black/50">
          {c.legal.back}
        </a>
        <p className="lp-mono mt-8 text-[10px] tracking-[0.18em] text-black/40">CUE / {kind.toUpperCase()}</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-[-0.05em] md:text-4xl">{title}</h1>
        <p className="mt-3 text-xs text-black/40">{c.legal.updated}</p>
        <div className="mt-10 space-y-10 border-t border-black/10 pt-10">{children}</div>
      </main>
      <footer className="border-t border-black/10">
        <div className="mx-auto flex max-w-[820px] flex-wrap items-center justify-between gap-3 px-5 py-6 text-[11px] text-black/40 md:px-8">
          <span>{c.legal.footer}</span>
          <a href="https://cue-lab.neikos.kr" className="lp-link-underline">{c.legal.testLab}</a>
        </div>
      </footer>
    </div>
  )
}

function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-lg font-semibold tracking-[-0.03em]">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-7 text-black/65">{children}</div>
    </section>
  )
}

export function LegalPage({ kind }: { kind: LegalKind }) {
  const { c } = useSite()
  return (
    <LegalShell kind={kind}>
      {c.legal[kind].map((section) => (
        <LegalSection key={section.title} title={section.title}>
          {section.blocks.map((block, index) => (
            <LegalBlockView key={index} block={block} />
          ))}
        </LegalSection>
      ))}
    </LegalShell>
  )
}
