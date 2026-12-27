import { StrictMode, useEffect, useMemo, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import './index.css'
import './preview.css'
import { useSmoothScroll } from './scrollMotion.ts'

type Pointer = { x: number; y: number; active: boolean }
type SceneDraw = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  dt: number,
  pointer: Pointer,
) => void

const TAU = Math.PI * 2

function mulberry32(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function useCanvasScene(draw: SceneDraw, reducedTime: number) {
  const ref = useRef<HTMLCanvasElement>(null)
  const pointer = useRef<Pointer>({ x: 0, y: 0, active: false })

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    let raf = 0
    let w = 0
    let h = 0
    let visible = true
    let last = performance.now()

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      if (rect.width < 1 || rect.height < 1) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      w = rect.width
      h = rect.height
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (reduced) draw(ctx, w, h, reducedTime, 0, pointer.current)
    }

    const frame = (now: number) => {
      raf = 0
      if (reduced || !visible || document.hidden) return
      const dt = Math.min(0.045, Math.max(0, (now - last) / 1000))
      last = now
      draw(ctx, w, h, (now - start) / 1000, dt, pointer.current)
      raf = requestAnimationFrame(frame)
    }

    const start = performance.now()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    resize()

    const io = new IntersectionObserver(
      (entries) => {
        visible = Boolean(entries[0]?.isIntersecting)
        if (visible && !reduced && !raf && !document.hidden) {
          last = performance.now()
          raf = requestAnimationFrame(frame)
        }
      },
      { threshold: 0.01 },
    )
    io.observe(canvas)

    const onVisibility = () => {
      if (!document.hidden && visible && !reduced && !raf) {
        last = performance.now()
        raf = requestAnimationFrame(frame)
      }
    }
    const onMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      pointer.current = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
        active: true,
      }
    }
    const onLeave = () => {
      pointer.current = { ...pointer.current, active: false }
    }

    document.addEventListener('visibilitychange', onVisibility)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerleave', onLeave)
    if (!reduced) raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerleave', onLeave)
    }
  }, [draw, reducedTime])

  return ref
}

/* ------------------------------------------------------------------ */
/* Scene 01 — Pointer Capture Field                                    */
/* ------------------------------------------------------------------ */

function createCaptureScene(): SceneDraw {
  const rand = mulberry32(27188)
  const particles = Array.from({ length: 420 }, () => ({
    x: rand(),
    y: rand(),
    px: rand(),
    py: rand(),
    speed: 0.12 + rand() * 0.32,
  }))

  return (ctx, w, h, t, dt, pointer) => {
    const loop = 10
    const p = ((t % loop) + loop) % loop / loop
    const move = smoothstep(0.02, 0.3, p)
    const autoX = w * (0.18 + 0.36 * move) + Math.sin(p * TAU) * w * 0.012
    const autoY = h * (0.78 - 0.28 * move) + Math.cos(p * TAU) * h * 0.01
    const ptrX = pointer.active ? pointer.x : autoX
    const ptrY = pointer.active ? pointer.y : autoY
    const pnx = clamp01(ptrX / w)
    const pny = clamp01(ptrY / h)

    const capture = smoothstep(0.38, 0.44, p) * (1 - smoothstep(0.72, 0.78, p))
    const answer = smoothstep(0.74, 0.84, p) * (1 - smoothstep(0.96, 1, p))
    const burst = p > 0.34 && p < 0.47 ? Math.sin(((p - 0.34) / 0.13) * Math.PI) : 0
    const scan = clamp01((p - 0.43) / 0.27)

    ctx.fillStyle = '#0b0b0b'
    ctx.fillRect(0, 0, w, h)

    const glow = ctx.createRadialGradient(ptrX, ptrY, 0, ptrX, ptrY, Math.max(w, h) * 0.55)
    glow.addColorStop(0, 'rgba(255,255,255,0.075)')
    glow.addColorStop(0.55, 'rgba(255,255,255,0.02)')
    glow.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, w, h)

    ctx.strokeStyle = 'rgba(255,255,255,0.055)'
    ctx.lineWidth = 1
    const grid = 34
    ctx.beginPath()
    for (let x = (w % grid) * 0.5; x < w; x += grid) {
      ctx.moveTo(x, 0)
      ctx.lineTo(x, h)
    }
    for (let y = (h % grid) * 0.5; y < h; y += grid) {
      ctx.moveTo(0, y)
      ctx.lineTo(w, y)
    }
    ctx.stroke()

    if (dt > 0) {
      for (const dot of particles) {
        const angle =
          Math.sin(dot.y * 5.4 + t * 0.34) * 1.8 +
          Math.cos(dot.x * 4.2 - t * 0.27) * 1.4 +
          Math.sin((dot.x + dot.y) * 6.1 + t * 0.48) * 0.55
        let vx = Math.cos(angle)
        let vy = Math.sin(angle)
        const dx = dot.x - pnx
        const dy = dot.y - pny
        const dist = Math.sqrt(dx * dx + dy * dy) + 0.025
        const pull = 1 / (dist * 5 + 1)
        vx += (-dy / dist) * 0.95 * pull - (dx / dist) * 0.18 * pull
        vy += (dx / dist) * 0.95 * pull - (dy / dist) * 0.18 * pull
        dot.px = dot.x
        dot.py = dot.y
        dot.x += vx * dot.speed * dt
        dot.y += vy * dot.speed * dt
        if (dot.x < -0.04) dot.x = 1.04
        if (dot.x > 1.04) dot.x = -0.04
        if (dot.y < -0.04) dot.y = 1.04
        if (dot.y > 1.04) dot.y = -0.04
        if (dot.x === 1.04 || dot.x === -0.04 || dot.y === 1.04 || dot.y === -0.04) {
          dot.px = dot.x
          dot.py = dot.y
        }
      }
    }

    ctx.lineCap = 'round'
    for (const dot of particles) {
      const d = Math.hypot(dot.x - pnx, dot.y - pny)
      const near = Math.max(0, 1 - d * 2.6)
      const alpha = 0.07 + near * 0.34 + capture * 0.08
      ctx.strokeStyle = `rgba(255,255,255,${alpha.toFixed(3)})`
      ctx.lineWidth = 0.55 + near * 0.85
      ctx.beginPath()
      ctx.moveTo(dot.px * w, dot.py * h)
      ctx.lineTo(dot.x * w, dot.y * h)
      ctx.stroke()
    }

    const panelW = Math.min(w * 0.76, 560)
    const panelH = Math.min(h * 0.58, 380)
    const panelX = (w - panelW) / 2
    const panelY = (h - panelH) / 2 + h * 0.02

    ctx.save()
    roundRect(ctx, panelX, panelY, panelW, panelH, 18)
    ctx.fillStyle = 'rgba(11,11,11,0.66)'
    ctx.fill()
    ctx.strokeStyle = `rgba(255,255,255,${(0.13 + capture * 0.3 + answer * 0.08).toFixed(3)})`
    ctx.lineWidth = 1
    ctx.stroke()

    const pad = panelW * 0.09
    ctx.strokeStyle = 'rgba(255,255,255,0.38)'
    ctx.lineWidth = 5
    ctx.lineCap = 'round'
    const qY = panelY + panelH * 0.22
    ctx.beginPath()
    ctx.moveTo(panelX + pad, qY)
    ctx.lineTo(panelX + pad + panelW * 0.58, qY)
    ctx.moveTo(panelX + pad, qY + 22)
    ctx.lineTo(panelX + pad + panelW * 0.38, qY + 22)
    ctx.stroke()

    const optionLabels = ['A', 'B', 'C', 'D']
    const rowH = panelH * 0.095
    const optX = panelX + pad
    const optY = panelY + panelH * 0.43
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Consolas, monospace'
    ctx.textBaseline = 'middle'
    for (let i = 0; i < 4; i++) {
      const y = optY + i * rowH
      const selected = i === 1 && answer > 0.05
      roundRect(ctx, optX, y, panelW * 0.66, rowH - 5, 7)
      ctx.fillStyle = selected ? `rgba(244,244,241,${(0.94 * answer).toFixed(3)})` : 'rgba(255,255,255,0.035)'
      ctx.fill()
      ctx.strokeStyle = selected ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.12)'
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.fillStyle = selected ? '#0b0b0b' : 'rgba(255,255,255,0.56)'
      ctx.fillText(optionLabels[i], optX + panelW * 0.045, y + (rowH - 5) / 2)
      ctx.fillStyle = selected ? 'rgba(11,11,11,0.66)' : 'rgba(255,255,255,0.2)'
      roundRect(ctx, optX + panelW * 0.12, y + (rowH - 5) / 2 - 2, panelW * (0.32 + (i % 2) * 0.1), 4, 2)
      ctx.fill()
    }
    ctx.restore()

    if (capture > 0.01) {
      const padBox = 12
      const x0 = panelX - padBox
      const y0 = panelY - padBox
      const x1 = panelX + panelW + padBox
      const y1 = panelY + panelH + padBox
      const arm = 22
      ctx.strokeStyle = `rgba(255,255,255,${(0.78 * capture).toFixed(3)})`
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(x0, y0 + arm)
      ctx.lineTo(x0, y0)
      ctx.lineTo(x0 + arm, y0)
      ctx.moveTo(x1 - arm, y0)
      ctx.lineTo(x1, y0)
      ctx.lineTo(x1, y0 + arm)
      ctx.moveTo(x1, y1 - arm)
      ctx.lineTo(x1, y1)
      ctx.lineTo(x1 - arm, y1)
      ctx.moveTo(x0 + arm, y1)
      ctx.lineTo(x0, y1)
      ctx.lineTo(x0, y1 - arm)
      ctx.stroke()

      const sy = panelY - padBox + (panelH + padBox * 2) * scan
      const scanGrad = ctx.createLinearGradient(x0, 0, x1, 0)
      scanGrad.addColorStop(0, 'rgba(255,255,255,0)')
      scanGrad.addColorStop(0.18, `rgba(255,255,255,${(0.6 * capture).toFixed(3)})`)
      scanGrad.addColorStop(0.82, `rgba(255,255,255,${(0.6 * capture).toFixed(3)})`)
      scanGrad.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.strokeStyle = scanGrad
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.moveTo(x0, sy)
      ctx.lineTo(x1, sy)
      ctx.stroke()
    }

    if (burst > 0.01) {
      ctx.strokeStyle = `rgba(255,255,255,${(burst * 0.72).toFixed(3)})`
      ctx.lineWidth = 1.2
      for (const [scale, alpha] of [
        [1, 1],
        [1.7, 0.5],
      ] as const) {
        ctx.globalAlpha = alpha
        ctx.beginPath()
        ctx.arc(ptrX, ptrY, 9 + (1 - burst) * 34 * scale, 0, TAU)
        ctx.stroke()
      }
      ctx.globalAlpha = 1
    }

    if (answer > 0.01) {
      const cardW = Math.min(panelW * 0.34, 170)
      const cardH = Math.min(panelH * 0.3, 104)
      const slide = (1 - answer) * 16
      const cx = panelX + panelW - cardW - 20 + slide
      const cy = panelY + panelH - cardH - 20 + slide * 0.6
      ctx.save()
      ctx.globalAlpha = answer
      roundRect(ctx, cx, cy, cardW, cardH, 14)
      ctx.fillStyle = '#f4f4f1'
      ctx.fill()
      ctx.fillStyle = '#0b0b0b'
      ctx.font = '600 8px ui-monospace, SFMono-Regular, Consolas, monospace'
      ctx.textBaseline = 'top'
      ctx.fillText('ANSWER', cx + 14, cy + 12)
      ctx.font = '650 34px "Geist Variable", "Segoe UI", sans-serif'
      ctx.fillText('B', cx + 14, cy + 28)
      ctx.fillStyle = 'rgba(11,11,11,0.45)'
      ctx.font = '500 8px ui-monospace, SFMono-Regular, Consolas, monospace'
      ctx.textAlign = 'right'
      ctx.fillText('CONFIDENCE 0.94', cx + cardW - 12, cy + cardH - 20)
      ctx.restore()
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.78)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.arc(ptrX, ptrY, 8, 0, TAU)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(ptrX - 14, ptrY)
    ctx.lineTo(ptrX - 4, ptrY)
    ctx.moveTo(ptrX + 4, ptrY)
    ctx.lineTo(ptrX + 14, ptrY)
    ctx.moveTo(ptrX, ptrY - 14)
    ctx.lineTo(ptrX, ptrY - 4)
    ctx.moveTo(ptrX, ptrY + 4)
    ctx.lineTo(ptrX, ptrY + 14)
    ctx.stroke()
    ctx.fillStyle = '#f4f4f1'
    ctx.beginPath()
    ctx.arc(ptrX, ptrY, 1.6, 0, TAU)
    ctx.fill()
  }
}

/* ------------------------------------------------------------------ */
/* Scene 03 — Aperture / Focus                                         */
/* ------------------------------------------------------------------ */

function createApertureScene(): SceneDraw {
  return (ctx, w, h, t, dt, pointer) => {
    void dt
    ctx.clearRect(0, 0, w, h)
    const cx = w * 0.5 + (pointer.active ? (pointer.x - w * 0.5) * 0.025 : 0)
    const cy = h * 0.5 + (pointer.active ? (pointer.y - h * 0.5) * 0.025 : 0)
    const R = Math.min(w, h) * 0.31
    const p = ((t % 11) + 11) % 11 / 11
    const open = smoothstep(0.06, 0.3, p) * (1 - smoothstep(0.84, 0.98, p))
    const focus = 0.5 + 0.5 * Math.sin(t * 0.75)
    const inner = R * (0.38 + 0.46 * open)

    ctx.save()
    ctx.translate(cx, cy)

    ctx.strokeStyle = 'rgba(11,11,11,0.16)'
    ctx.lineWidth = 1
    for (const [radius, alpha] of [
      [R * 1.32, 0.14],
      [R * 1.16, 0.22],
      [R * 0.3, 0.16],
    ] as const) {
      ctx.strokeStyle = `rgba(11,11,11,${alpha})`
      ctx.beginPath()
      ctx.arc(0, 0, radius, 0, TAU)
      ctx.stroke()
    }

    for (let i = 0; i < 72; i++) {
      const angle = (i / 72) * TAU
      const major = i % 6 === 0
      const r1 = R * 1.16
      const r2 = r1 + (major ? 10 : 5)
      ctx.strokeStyle = `rgba(11,11,11,${major ? 0.34 : 0.16})`
      ctx.beginPath()
      ctx.moveTo(Math.cos(angle) * r1, Math.sin(angle) * r1)
      ctx.lineTo(Math.cos(angle) * r2, Math.sin(angle) * r2)
      ctx.stroke()
    }

    const blades = 16
    const rot = t * 0.045
    for (let i = 0; i < blades; i++) {
      const a0 = (i / blades) * TAU + rot
      const a1 = a0 + TAU / blades
      const aMid = (a0 + a1) * 0.5
      const ix = Math.cos(a0) * inner
      const iy = Math.sin(a0) * inner
      const ox = Math.cos(a1 + 0.12) * R
      const oy = Math.sin(a1 + 0.12) * R
      const ox2 = Math.cos(aMid + 0.5) * R * 1.02
      const oy2 = Math.sin(aMid + 0.5) * R * 1.02
      ctx.beginPath()
      ctx.moveTo(ix, iy)
      ctx.lineTo(ox, oy)
      ctx.lineTo(ox2, oy2)
      ctx.closePath()
      ctx.fillStyle = `rgba(11,11,11,${(0.035 + (i % 3) * 0.012).toFixed(3)})`
      ctx.fill()
      ctx.strokeStyle = `rgba(11,11,11,${(0.25 + (i % 2) * 0.08).toFixed(3)})`
      ctx.lineWidth = 0.9
      ctx.stroke()
    }

    ctx.beginPath()
    for (let i = 0; i < blades; i++) {
      const a = (i / blades) * TAU + rot
      const x = Math.cos(a) * inner
      const y = Math.sin(a) * inner
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.closePath()
    ctx.fillStyle = '#fbfbfa'
    ctx.fill()
    ctx.strokeStyle = 'rgba(11,11,11,0.72)'
    ctx.lineWidth = 1.3
    ctx.stroke()

    const pulseR = inner * (0.72 + 0.08 * focus)
    ctx.strokeStyle = `rgba(11,11,11,${(0.25 + 0.35 * (1 - focus)).toFixed(3)})`
    ctx.lineWidth = 1
    ctx.setLineDash([3, 6])
    ctx.beginPath()
    ctx.arc(0, 0, pulseR, 0, TAU)
    ctx.stroke()
    ctx.setLineDash([])

    ctx.fillStyle = '#0b0b0b'
    ctx.beginPath()
    ctx.arc(0, 0, Math.max(2, inner * 0.085), 0, TAU)
    ctx.fill()
    ctx.strokeStyle = 'rgba(11,11,11,0.45)'
    ctx.beginPath()
    ctx.moveTo(-inner - 20, 0)
    ctx.lineTo(-inner - 8, 0)
    ctx.moveTo(inner + 8, 0)
    ctx.lineTo(inner + 20, 0)
    ctx.moveTo(0, -inner - 20)
    ctx.lineTo(0, -inner - 8)
    ctx.moveTo(0, inner + 8)
    ctx.lineTo(0, inner + 20)
    ctx.stroke()

    ctx.restore()
  }
}

/* ------------------------------------------------------------------ */
/* Scene 04 — Local Core / Gravity Field                               */
/* ------------------------------------------------------------------ */

function createLocalCoreScene(): SceneDraw {
  const rand = mulberry32(9831)
  const stars = Array.from({ length: 110 }, () => ({
    x: rand(),
    y: rand(),
    r: 0.4 + rand() * 1.1,
    a: 0.1 + rand() * 0.35,
  }))
  const disk = Array.from({ length: 560 }, () => ({
    angle: rand() * TAU,
    radius: 0.21 + rand() * 0.25,
    speed: 0.38 + rand() * 0.6,
    size: 0.5 + rand() * 1.2,
    phase: rand() * TAU,
  }))

  return (ctx, w, h, t, dt, pointer) => {
    void dt
    ctx.fillStyle = '#070707'
    ctx.fillRect(0, 0, w, h)
    const cx = w * 0.62 + (pointer.active ? (pointer.x - w * 0.62) * 0.018 : 0)
    const cy = h * 0.5
    const R = Math.min(w, h)

    for (const star of stars) {
      ctx.fillStyle = `rgba(255,255,255,${star.a.toFixed(3)})`
      ctx.beginPath()
      ctx.arc(star.x * w, star.y * h, star.r, 0, TAU)
      ctx.fill()
    }

    const warp = (x: number, y: number) => {
      const dx = x - cx
      const dy = y - cy
      const r = Math.hypot(dx, dy)
      const pull = (R * 0.048) / Math.max(r, R * 0.035)
      const scale = 1 + pull * 0.6
      return [cx + dx * scale, cy + dy * scale] as const
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.075)'
    ctx.lineWidth = 1
    const step = R * 0.085
    for (let offset = -11; offset <= 11; offset++) {
      for (const vertical of [true, false]) {
        ctx.beginPath()
        let started = false
        for (let s = -18; s <= 18; s++) {
          const x = vertical ? cx + offset * step : cx + s * (step * 0.62)
          const y = vertical ? cy + s * (step * 0.62) : cy + offset * step
          const [wx, wy] = warp(x, y)
          if (!started) {
            ctx.moveTo(wx, wy)
            started = true
          } else ctx.lineTo(wx, wy)
        }
        ctx.stroke()
      }
    }

    const glow = ctx.createRadialGradient(cx, cy, R * 0.06, cx, cy, R * 0.4)
    glow.addColorStop(0, 'rgba(255,255,255,0.16)')
    glow.addColorStop(0.35, 'rgba(255,255,255,0.055)')
    glow.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(cx, cy, R * 0.4, 0, TAU)
    ctx.fill()

    for (const mote of disk) {
      const angle = mote.angle + t * mote.speed * 0.2
      const radius = R * mote.radius * (0.96 + 0.04 * Math.sin(t * 0.4 + mote.phase))
      const x = cx + Math.cos(angle) * radius
      const y = cy + Math.sin(angle) * radius * 0.34
      const beaming = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.cos(angle - 0.4), 1.8)
      const alpha = 0.08 + beaming * 0.55
      ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`
      ctx.beginPath()
      ctx.arc(x, y, mote.size, 0, TAU)
      ctx.fill()
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.2)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.ellipse(cx, cy, R * 0.245, R * 0.092, 0, 0, TAU)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'
    ctx.beginPath()
    ctx.ellipse(cx, cy, R * 0.208, R * 0.08, 0, 0, TAU)
    ctx.stroke()

    ctx.fillStyle = '#000'
    ctx.beginPath()
    ctx.arc(cx, cy, R * 0.105, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.82)'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.arc(cx, cy, R * 0.112, 0, TAU)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(cx, cy, R * 0.128, 0, TAU)
    ctx.stroke()
  }
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

function useReveal() {
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('.pv-reveal'))
    if (!nodes.length) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      nodes.forEach((node) => node.classList.add('is-in'))
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in')
            observer.unobserve(entry.target)
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -36px 0px' },
    )
    nodes.forEach((node) => observer.observe(node))
    return () => observer.disconnect()
  }, [])
}

export default function Preview() {
  useSmoothScroll()
  useReveal()
  const capture = useMemo(() => createCaptureScene(), [])
  const aperture = useMemo(() => createApertureScene(), [])
  const core = useMemo(() => createLocalCoreScene(), [])
  const captureRef = useCanvasScene(capture, 8.7)
  const apertureRef = useCanvasScene(aperture, 4.6)
  const coreRef = useCanvasScene(core, 6.0)

  return (
    <div className="pv-root">
      <div className="pv-progress" />
      <header className="pv-topbar">
        <a className="pv-brand" href="/">
          <span className="pv-brand-mark">C</span>
          <span>Cue</span>
        </a>
        <div className="pv-top-meta pv-mono">
          <span>Motion Study / Preview 01</span>
          <span className="pv-top-dot" aria-hidden="true" />
        </div>
      </header>

      <main>
        <section className="pv-hero">
          <div className="pv-wrap pv-hero-grid">
            <div className="pv-hero-copy">
              <span className="pv-eyebrow pv-eyebrow-dark">Reference-driven procedural motion</span>
              <h1>
                한 번의 동작,
                <span>조용한 답.</span>
              </h1>
              <p className="pv-hero-sub">
                포인터 아래 문제를 읽고, 연결한 AI가 답을 조용히 보여줍니다. 모든 모션은 코드로
                생성되는 모노크롬 절차적 그래픽입니다.
              </p>
              <div className="pv-hero-meta pv-mono">
                <span>
                  <b>Scene 01</b> / Pointer Capture Field
                </span>
                <span>
                  <b>Canvas 2D</b> / Seeded 27188
                </span>
                <span>
                  <b>0</b> external assets
                </span>
              </div>
            </div>
            <div className="pv-stage">
              <div className="pv-stage-grid" aria-hidden="true" />
              <canvas ref={captureRef} aria-label="포인터 캡처 필드 모션 스터디" />
              <span className="pv-stage-label pv-mono">LIVE / 60fps target / pointer aware</span>
              <span className="pv-stage-corner pv-mono">Capture → Infer → Answer</span>
            </div>
          </div>
        </section>

        <section className="pv-section">
          <div className="pv-wrap">
            <div className="pv-section-head pv-reveal">
              <div>
                <span className="pv-eyebrow">01 / Quiet Answer</span>
                <h2 className="pv-section-title">
                  답은 다섯 가지 방식으로,
                  <br />
                  <em>조용히 도착합니다.</em>
                </h2>
              </div>
              <p className="pv-section-desc">
                하나의 답이 오버레이, 트레이, 키보드 LED, 화면 밝기, Cue Air로 각각 다른 리듬과
                형태로 전달됩니다. 같은 정보라도 매체마다 다른 절제된 움직임을 사용합니다.
              </p>
            </div>

            <div className="pv-channels pv-reveal">
              <article className="pv-channel">
                <div className="pv-channel-top pv-mono">
                  <span>01</span>
                  <span>Overlay</span>
                </div>
                <div className="pv-channel-visual">
                  <div className="pv-overlay-card">
                    <small className="pv-mono">ANSWER</small>
                    <strong>B</strong>
                  </div>
                </div>
                <div className="pv-channel-name">
                  오버레이 배지 <span>FADE / SCALE</span>
                </div>
              </article>

              <article className="pv-channel">
                <div className="pv-channel-top pv-mono">
                  <span>02</span>
                  <span>Tray</span>
                </div>
                <div className="pv-channel-visual">
                  <div className="pv-tray">
                    <div className="pv-tray-icon">
                      <i />
                      <i />
                      <i />
                      <i />
                      <i />
                      <i />
                      <i />
                      <i />
                      <i />
                      <b>B</b>
                    </div>
                  </div>
                </div>
                <div className="pv-channel-name">
                  트레이 아이콘 <span>MORPH</span>
                </div>
              </article>

              <article className="pv-channel">
                <div className="pv-channel-top pv-mono">
                  <span>03</span>
                  <span>Keyboard LED</span>
                </div>
                <div className="pv-channel-visual">
                  <div className="pv-led">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
                <div className="pv-channel-name">
                  키보드 LED <span>02 BLINKS</span>
                </div>
              </article>

              <article className="pv-channel">
                <div className="pv-channel-top pv-mono">
                  <span>04</span>
                  <span>Brightness</span>
                </div>
                <div className="pv-channel-visual">
                  <div className="pv-brightness">
                    <span className="pv-mono">DIMMER</span>
                  </div>
                </div>
                <div className="pv-channel-name">
                  화면 밝기 <span>PULSE</span>
                </div>
              </article>

              <article className="pv-channel">
                <div className="pv-channel-top pv-mono">
                  <span>05</span>
                  <span>Cue Air</span>
                </div>
                <div className="pv-channel-visual">
                  <div className="pv-air">
                    <span className="pv-air-ring" />
                    <span className="pv-air-ring" />
                    <span className="pv-air-ring" />
                    <div className="pv-air-phone">B</div>
                  </div>
                </div>
                <div className="pv-channel-name">
                  Cue Air <span>LOCAL RIPPLE</span>
                </div>
              </article>
            </div>
          </div>
        </section>

        <section className="pv-section pv-section-dark">
          <div className="pv-wrap pv-aperture-grid">
            <div className="pv-aperture-stage pv-reveal">
              <canvas ref={apertureRef} aria-label="조리개 포커스 모션 스터디" />
            </div>
            <div className="pv-copy-block pv-reveal">
              <span className="pv-eyebrow pv-eyebrow-dark">02 / Aperture</span>
              <h3>
                읽고, 집중하고,
                <br />
                다시 닫힙니다.
              </h3>
              <p>
                화면 전체를 뒤지는 대신 포인터가 가리키는 문제에 초점을 맞춥니다. 조리개 모티프는
                캡처와 보호의 경계를 모노크롬 기하학으로 표현합니다.
              </p>
              <div className="pv-rule-list">
                <div>
                  <span>Focus</span>
                  <strong>Pointer anchor</strong>
                </div>
                <div>
                  <span>Protection</span>
                  <strong>Fail-closed</strong>
                </div>
                <div>
                  <span>Motion</span>
                  <strong>16 blades / slow loop</strong>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="pv-core">
          <canvas ref={coreRef} aria-label="로컬 코어 중력장 모션 스터디" />
          <div className="pv-wrap pv-core-content">
            <div>
              <span className="pv-eyebrow pv-eyebrow-dark">03 / Local Core</span>
              <h2 className="pv-core-title">
                컴퓨팅은 여기서,
                <span>밖으로 나가지 않습니다.</span>
              </h2>
            </div>
            <div className="pv-core-bottom">
              <p className="pv-core-note">
                중력 렌즈처럼 휘어지는 그리드는 사용자의 화면과 로컬 AI가 PC 안에서만 순환하는
                구조를 상징합니다. 계정도, 서버도, 텔레메트리도 없습니다.
              </p>
              <div className="pv-core-stats pv-mono">
                <div>
                  <strong>00</strong>
                  <span>Cloud calls</span>
                </div>
                <div>
                  <strong>00</strong>
                  <span>Accounts</span>
                </div>
                <div>
                  <strong>27188</strong>
                  <span>Fixed seed</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="pv-footer">
        <div className="pv-wrap">
          <div className="pv-footer-top">
            <div className="pv-footer-word">Cue</div>
            <p className="pv-footer-note">
              네 개의 장면, 하나의 모노크롬 모션 언어. 브랜드에 맞으면 실제 랜딩의 히어로·기능
              섹션·전환으로 확장합니다.
            </p>
          </div>
          <div className="pv-footer-links">
            <a className="pv-btn pv-btn-solid" href="/">
              기존 랜딩 보기
            </a>
            <a className="pv-btn" href="https://lab.cue.neikos.kr">
              Cue Test Lab
            </a>
            <a className="pv-btn" href="https://github.com/gguatit/cue/releases/latest">
              최신 릴리즈
            </a>
          </div>
          <div className="pv-footer-meta pv-mono">
            <span>Cue / Procedural Motion Study / Preview 01</span>
            <span>Monochrome · Canvas 2D · No external assets</span>
          </div>
        </div>
      </footer>
    </div>
  )
}

const container = document.getElementById('root')!
const host = window as typeof window & { __cuePreviewRoot?: ReturnType<typeof createRoot> }
const root = (host.__cuePreviewRoot ??= createRoot(container))
root.render(
  <StrictMode>
    <Preview />
  </StrictMode>,
)
