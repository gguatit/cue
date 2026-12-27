import { useMemo } from 'react'
import {
  TAU,
  clamp01,
  mulberry32,
  smoothstep,
  useSceneCanvas,
  type SceneDraw,
} from './engine.ts'

/* ------------------------------------------------------------------ */
/* Scene 01 — Capture field (hero background)                         */
/* ------------------------------------------------------------------ */

function createCaptureField(): SceneDraw {
  const rand = mulberry32(27188)
  const particles = Array.from({ length: 300 }, () => ({
    x: rand(),
    y: rand(),
    px: rand(),
    py: rand(),
    speed: 0.11 + rand() * 0.3,
    size: 0.5 + rand() * 0.9,
  }))
  const bloom = Array.from({ length: 7 }, () => ({
    x: rand(),
    y: rand(),
    r: 0.18 + rand() * 0.22,
    phase: rand() * TAU,
    drift: 0.3 + rand() * 0.7,
  }))

  return (ctx, w, h, t, dt, input) => {
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = '#0b0b0b'
    ctx.fillRect(0, 0, w, h)

    const cx = w * 0.5
    const cy = h * 0.48
    const ptr = input.pointer
    const px = ptr.active ? ptr.x : cx + Math.sin(t * 0.33) * w * 0.22
    const py = ptr.active ? ptr.y : cy + Math.cos(t * 0.27) * h * 0.16
    const impulse = input.impulse
    const click = input.click

    const baseGlow = ctx.createRadialGradient(px, py, 0, px, py, Math.max(w, h) * 0.62)
    baseGlow.addColorStop(0, `rgba(255,255,255,${(0.09 + impulse * 0.1).toFixed(3)})`)
    baseGlow.addColorStop(0.5, 'rgba(255,255,255,0.025)')
    baseGlow.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = baseGlow
    ctx.fillRect(0, 0, w, h)

    for (const b of bloom) {
      const bx = w * (0.5 + Math.sin(t * 0.12 * b.drift + b.phase) * 0.42)
      const by = h * (0.48 + Math.cos(t * 0.1 * b.drift + b.phase * 1.7) * 0.38)
      const gr = ctx.createRadialGradient(bx, by, 0, bx, by, b.r * Math.max(w, h))
      gr.addColorStop(0, `rgba(255,255,255,${(0.035 + impulse * 0.03).toFixed(3)})`)
      gr.addColorStop(0.55, 'rgba(255,255,255,0.012)')
      gr.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = gr
      ctx.fillRect(0, 0, w, h)
    }

    // Slightly warped grid: bends toward the pointer, and snaps outward on input.
    ctx.lineWidth = 1
    const grid = 38
    const cols = Math.ceil(w / grid) + 2
    const rows = Math.ceil(h / grid) + 2
    ctx.strokeStyle = `rgba(255,255,255,${(0.05 + impulse * 0.045).toFixed(3)})`
    const warp = (x: number, y: number) => {
      const dx = x - px
      const dy = y - py
      const dist = Math.sqrt(dx * dx + dy * dy) + 30
      const pull = (1 / dist) * 38 * (1 + impulse * 1.8)
      return [x + (dx / dist) * pull, y + (dy / dist) * pull] as const
    }
    for (let i = 0; i < cols; i++) {
      const x = i * grid
      ctx.beginPath()
      for (let j = 0; j < rows; j++) {
        const [wx, wy] = warp(x, j * grid)
        if (j === 0) ctx.moveTo(wx, wy)
        else ctx.lineTo(wx, wy)
      }
      ctx.stroke()
    }
    for (let j = 0; j < rows; j++) {
      const y = j * grid
      ctx.beginPath()
      for (let i = 0; i < cols; i++) {
        const [wx, wy] = warp(i * grid, y)
        if (i === 0) ctx.moveTo(wx, wy)
        else ctx.lineTo(wx, wy)
      }
      ctx.stroke()
    }

    const pnx = clamp01(px / w)
    const pny = clamp01(py / h)
    if (dt > 0) {
      const boost = 1 + impulse * 0.9
      for (const dot of particles) {
        const angle =
          Math.sin(dot.y * 5.2 + t * 0.32) * 1.7 +
          Math.cos(dot.x * 4.1 - t * 0.25) * 1.35 +
          Math.sin((dot.x + dot.y) * 6.3 + t * 0.46) * 0.55
        let vx = Math.cos(angle)
        let vy = Math.sin(angle)
        const dx = dot.x - pnx
        const dy = dot.y - pny
        const dist = Math.sqrt(dx * dx + dy * dy) + 0.024
        const pull = 1 / (dist * 4.6 + 1)
        vx += (-dy / dist) * 1.05 * pull - (dx / dist) * 0.16 * pull
        vy += (dx / dist) * 1.05 * pull - (dy / dist) * 0.16 * pull
        dot.px = dot.x
        dot.py = dot.y
        dot.x += vx * dot.speed * dt * boost
        dot.y += vy * dot.speed * dt * boost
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
      const near = Math.max(0, 1 - d * 2.4)
      const alpha = 0.07 + near * 0.37 + impulse * 0.12
      ctx.strokeStyle = `rgba(255,255,255,${alpha.toFixed(3)})`
      ctx.lineWidth = dot.size * (0.55 + near * 0.8)
      ctx.beginPath()
      ctx.moveTo(dot.px * w, dot.py * h)
      ctx.lineTo(dot.x * w, dot.y * h)
      ctx.stroke()
    }

    // Slow orbital arcs around the capture point.
    ctx.save()
    ctx.translate(cx, cy)
    const orbit = Math.min(w, h) * 0.34
    for (const [scale, speed, alpha, dash] of [
      [1, 0.07, 0.28, [2, 10]],
      [0.82, -0.11, 0.18, [18, 14]],
      [1.18, 0.04, 0.13, [1, 16]],
    ] as const) {
      ctx.save()
      ctx.rotate(t * speed + impulse * 0.35)
      ctx.strokeStyle = `rgba(255,255,255,${(alpha + impulse * 0.25).toFixed(3)})`
      ctx.lineWidth = 1
      ctx.setLineDash([...dash])
      ctx.beginPath()
      ctx.arc(0, 0, orbit * scale * (1 + impulse * 0.05), 0, TAU)
      ctx.stroke()
      ctx.restore()
    }
    ctx.restore()

    // Keyboard / click shockwaves: a restrained monochrome burst.
    if (impulse > 0.01) {
      const burst = 1 - impulse
      const radius = 30 + burst * Math.max(w, h) * 0.58
      ctx.strokeStyle = `rgba(255,255,255,${(impulse * 0.42).toFixed(3)})`
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.arc(px, py, radius, 0, TAU)
      ctx.stroke()
      ctx.strokeStyle = `rgba(255,255,255,${(impulse * 0.2).toFixed(3)})`
      ctx.beginPath()
      ctx.arc(px, py, radius * 0.72, 0, TAU)
      ctx.stroke()
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + t * 0.2
        ctx.beginPath()
        ctx.moveTo(px + Math.cos(a) * (radius + 8), py + Math.sin(a) * (radius + 8))
        ctx.lineTo(px + Math.cos(a) * (radius + 22), py + Math.sin(a) * (radius + 22))
        ctx.stroke()
      }
    }

    if (click > 0.01) {
      const radius = 12 + (1 - click) * 84
      ctx.strokeStyle = `rgba(255,255,255,${(click * 0.75).toFixed(3)})`
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.arc(px, py, radius, 0, TAU)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(px, py, radius * 0.58, 0, TAU)
      ctx.stroke()
    }

    // Pointer reticle (also driven by real pointer movement over the stage).
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.arc(px, py, 8, 0, TAU)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(px - 16, py)
    ctx.lineTo(px - 4, py)
    ctx.moveTo(px + 4, py)
    ctx.lineTo(px + 16, py)
    ctx.moveTo(px, py - 16)
    ctx.lineTo(px, py - 4)
    ctx.moveTo(px, py + 4)
    ctx.lineTo(px, py + 16)
    ctx.stroke()
    ctx.fillStyle = '#f4f4f1'
    ctx.beginPath()
    ctx.arc(px, py, 1.7, 0, TAU)
    ctx.fill()
  }
}

/* ------------------------------------------------------------------ */
/* Scene 02 — Aperture field (honest section background)              */
/* ------------------------------------------------------------------ */

function createApertureField(dark: boolean): SceneDraw {
  const stroke = dark ? '255,255,255' : '11,11,11'
  return (ctx, w, h, t, dt, input) => {
    void dt
    ctx.clearRect(0, 0, w, h)
    const wide = w > 900
    const baseX = wide ? w * 0.72 : w * 0.5
    const baseY = wide ? h * 0.5 : h * 0.44
    const ptr = input.pointer
    const cx = baseX + (ptr.active ? (ptr.x - baseX) * 0.07 : 0)
    const cy = baseY + (ptr.active ? (ptr.y - baseY) * 0.045 : 0)
    const R = Math.min(w, h) * (wide ? 0.44 : 0.56)
    const impulse = input.impulse
    const p = ((t % 16) + 16) % 16 / 16
    const breathe = smoothstep(0.05, 0.3, p) * (1 - smoothstep(0.82, 0.98, p))
    const open = clamp01(0.28 + breathe * 0.5 + impulse * 0.22)
    const inner = R * (0.26 + open * 0.48)

    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(Math.sin(t * 0.06) * 0.12)

    for (const [radius, alpha] of [
      [R * 1.42, 0.12],
      [R * 1.23, 0.18],
      [R * 1.06, 0.28],
    ] as const) {
      ctx.strokeStyle = `rgba(${stroke},${(alpha + impulse * 0.2).toFixed(3)})`
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(0, 0, radius, 0, TAU)
      ctx.stroke()
    }

    for (let i = 0; i < 96; i++) {
      const angle = (i / 96) * TAU
      const major = i % 8 === 0
      const r1 = R * 1.23
      const r2 = r1 + (major ? 16 : 7)
      ctx.strokeStyle = `rgba(${stroke},${(major ? 0.36 : 0.16) + impulse * 0.2})`
      ctx.beginPath()
      ctx.moveTo(Math.cos(angle) * r1, Math.sin(angle) * r1)
      ctx.lineTo(Math.cos(angle) * r2, Math.sin(angle) * r2)
      ctx.stroke()
    }

    ctx.strokeStyle = `rgba(${stroke},${(0.16 + impulse * 0.16).toFixed(3)})`
    ctx.setLineDash([2, 9])
    ctx.beginPath()
    ctx.arc(0, 0, R * 1.55, 0, TAU)
    ctx.stroke()
    ctx.setLineDash([])

    const blades = 16
    const rot = t * 0.05 + impulse * 0.55
    for (let i = 0; i < blades; i++) {
      const a0 = (i / blades) * TAU + rot
      const a1 = a0 + TAU / blades
      const aMid = (a0 + a1) * 0.5
      const ix = Math.cos(a0) * inner
      const iy = Math.sin(a0) * inner
      const ox = Math.cos(a1 + 0.12) * R
      const oy = Math.sin(a1 + 0.12) * R
      const ox2 = Math.cos(aMid + 0.5) * R * 1.05
      const oy2 = Math.sin(aMid + 0.5) * R * 1.05
      ctx.beginPath()
      ctx.moveTo(ix, iy)
      ctx.lineTo(ox, oy)
      ctx.lineTo(ox2, oy2)
      ctx.closePath()
      ctx.fillStyle = `rgba(${stroke},${(0.028 + (i % 3) * 0.009 + impulse * 0.03).toFixed(3)})`
      ctx.fill()
      ctx.strokeStyle = `rgba(${stroke},${(0.18 + (i % 2) * 0.08 + impulse * 0.18).toFixed(3)})`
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
    ctx.strokeStyle = `rgba(${stroke},${(0.52 + impulse * 0.25).toFixed(3)})`
    ctx.lineWidth = 1.25
    ctx.stroke()

    const focusPulse = 0.5 + 0.5 * Math.sin(t * 0.62)
    const pulseR = inner * (0.52 + 0.12 * focusPulse)
    ctx.strokeStyle = `rgba(${stroke},${(0.16 + 0.18 * (1 - focusPulse)).toFixed(3)})`
    ctx.setLineDash([3, 7])
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(0, 0, pulseR, 0, TAU)
    ctx.stroke()
    ctx.setLineDash([])

    ctx.fillStyle = dark ? `rgba(255,255,255,${(0.1 + impulse * 0.25).toFixed(3)})` : `rgba(11,11,11,${(0.18 + impulse * 0.25).toFixed(3)})`
    ctx.beginPath()
    ctx.arc(0, 0, Math.max(2, inner * 0.055), 0, TAU)
    ctx.fill()
    ctx.restore()

    if (impulse > 0.01) {
      const radius = R * (0.5 + (1 - impulse) * 2.4)
      ctx.strokeStyle = `rgba(${stroke},${(impulse * 0.22).toFixed(3)})`
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(cx, cy, radius, 0, TAU)
      ctx.stroke()
    }

    // pointer crosshair micro tick
    if (ptr.active) {
      ctx.strokeStyle = `rgba(${stroke},0.35)`
      ctx.lineWidth = 0.8
      ctx.beginPath()
      ctx.arc(ptr.x, ptr.y, 10, 0, TAU)
      ctx.moveTo(ptr.x - 18, ptr.y)
      ctx.lineTo(ptr.x - 5, ptr.y)
      ctx.moveTo(ptr.x + 5, ptr.y)
      ctx.lineTo(ptr.x + 18, ptr.y)
      ctx.moveTo(ptr.x, ptr.y - 18)
      ctx.lineTo(ptr.x, ptr.y - 5)
      ctx.moveTo(ptr.x, ptr.y + 5)
      ctx.lineTo(ptr.x, ptr.y + 18)
      ctx.stroke()
    }
  }
}

/* ------------------------------------------------------------------ */
/* Scene 03 — Local core field (privacy panel background)             */
/* ------------------------------------------------------------------ */

function createLocalCoreField(dark: boolean): SceneDraw {
  const stroke = dark ? '255,255,255' : '11,11,11'
  const rand = mulberry32(9831)
  const stars = Array.from({ length: 70 }, () => ({
    x: rand(),
    y: rand(),
    r: 0.35 + rand() * 0.9,
    a: 0.12 + rand() * 0.34,
  }))
  const disk = Array.from({ length: 360 }, () => ({
    angle: rand() * TAU,
    radius: 0.21 + rand() * 0.24,
    speed: 0.4 + rand() * 0.65,
    size: 0.45 + rand() * 1.1,
    phase: rand() * TAU,
  }))

  return (ctx, w, h, t, dt, input) => {
    void dt
    ctx.clearRect(0, 0, w, h)
    const ptr = input.pointer
    const cx = w * 0.58 + (ptr.active ? (ptr.x - w * 0.58) * 0.04 : 0)
    const cy = h * 0.46 + (ptr.active ? (ptr.y - h * 0.46) * 0.03 : 0)
    const R = Math.min(w, h)
    const impulse = input.impulse

    for (const star of stars) {
      ctx.fillStyle = `rgba(${stroke},${(star.a * (0.55 + impulse * 0.5)).toFixed(3)})`
      ctx.beginPath()
      ctx.arc(star.x * w, star.y * h, star.r, 0, TAU)
      ctx.fill()
    }

    const warp = (x: number, y: number) => {
      const dx = x - cx
      const dy = y - cy
      const r = Math.hypot(dx, dy) + 1
      const pull = (R * 0.14) / Math.max(r, R * 0.06)
      const scale = 1 + pull * 0.52 * (1 + impulse * 0.6)
      return [cx + dx * scale, cy + dy * scale] as const
    }

    ctx.strokeStyle = `rgba(${stroke},0.07)`
    ctx.lineWidth = 1
    const step = Math.max(26, R * 0.095)
    const span = Math.ceil(Math.max(w, h) / step) + 4
    for (let offset = -span; offset <= span; offset++) {
      for (const vertical of [true, false]) {
        ctx.beginPath()
        let started = false
        for (let s = -span; s <= span; s++) {
          const x = vertical ? cx + offset * step : cx + s * (step * 0.72)
          const y = vertical ? cy + s * (step * 0.72) : cy + offset * step
          const [wx, wy] = warp(x, y)
          if (!started) {
            ctx.moveTo(wx, wy)
            started = true
          } else ctx.lineTo(wx, wy)
        }
        ctx.stroke()
      }
    }

    const glow = ctx.createRadialGradient(cx, cy, R * 0.04, cx, cy, R * 0.36)
    glow.addColorStop(0, `rgba(${stroke},${(0.14 + impulse * 0.1).toFixed(3)})`)
    glow.addColorStop(0.4, `rgba(${stroke},0.045)`)
    glow.addColorStop(1, `rgba(${stroke},0)`)
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(cx, cy, R * 0.36, 0, TAU)
    ctx.fill()

    const boost = 1 + impulse * 0.8
    for (const mote of disk) {
      const angle = mote.angle + t * mote.speed * 0.2 * boost
      const radius = R * mote.radius * (0.96 + 0.04 * Math.sin(t * 0.4 + mote.phase))
      const x = cx + Math.cos(angle) * radius
      const y = cy + Math.sin(angle) * radius * 0.34
      const beaming = 0.28 + 0.72 * Math.pow(0.5 + 0.5 * Math.cos(angle - 0.4), 1.8)
      const alpha = (dark ? 0.1 : 0.08) + beaming * (dark ? 0.52 : 0.28)
      ctx.fillStyle = `rgba(${stroke},${alpha.toFixed(3)})`
      ctx.beginPath()
      ctx.arc(x, y, mote.size, 0, TAU)
      ctx.fill()
    }

    ctx.strokeStyle = `rgba(${stroke},${(dark ? 0.2 : 0.14) + impulse * 0.15})`
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.ellipse(cx, cy, R * 0.25, R * 0.092, 0, 0, TAU)
    ctx.stroke()
    ctx.strokeStyle = `rgba(${stroke},${(dark ? 0.56 : 0.42) + impulse * 0.2})`
    ctx.lineWidth = 1.3
    ctx.beginPath()
    ctx.ellipse(cx, cy, R * 0.212, R * 0.08, 0, 0, TAU)
    ctx.stroke()

    ctx.fillStyle = dark ? '#0b0b0b' : '#f4f4f1'
    ctx.beginPath()
    ctx.arc(cx, cy, R * 0.105, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = `rgba(${stroke},0.78)`
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.arc(cx, cy, R * 0.113, 0, TAU)
    ctx.stroke()

    if (impulse > 0.01) {
      const radius = R * (0.16 + (1 - impulse) * 0.6)
      ctx.strokeStyle = `rgba(${stroke},${(impulse * 0.28).toFixed(3)})`
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(cx, cy, radius, 0, TAU)
      ctx.stroke()
    }
  }
}

/* ------------------------------------------------------------------ */
/* Scene 04 — Signal field (download section background)              */
/* ------------------------------------------------------------------ */

function createSignalField(): SceneDraw {
  const rand = mulberry32(4177)
  const streaks = Array.from({ length: 180 }, () => ({
    angle: rand() * TAU,
    radius: 0.22 + rand() * 0.72,
    speed: 0.08 + rand() * 0.25,
    size: 0.5 + rand() * 1.3,
    phase: rand() * TAU,
  }))

  return (ctx, w, h, t, dt, input) => {
    void dt
    ctx.clearRect(0, 0, w, h)
    const wide = w > 900
    const baseX = wide ? w * 0.78 : w * 0.54
    const baseY = wide ? h * 0.46 : h * 0.38
    const ptr = input.pointer
    const cx = baseX + (ptr.active ? (ptr.x - baseX) * 0.04 : 0)
    const cy = baseY + (ptr.active ? (ptr.y - baseY) * 0.03 : 0)
    const R = Math.min(w, h) * (wide ? 0.74 : 0.7)
    const impulse = input.impulse

    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.9)
    glow.addColorStop(0, `rgba(255,255,255,${(0.08 + impulse * 0.1).toFixed(3)})`)
    glow.addColorStop(0.45, 'rgba(255,255,255,0.025)')
    glow.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, w, h)

    for (let i = 0; i < 7; i++) {
      const radius = R * (0.18 + i * 0.12) + impulse * 18
      ctx.strokeStyle = `rgba(255,255,255,${(0.12 - i * 0.012 + impulse * 0.12).toFixed(3)})`
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.ellipse(cx, cy, radius, radius * 0.56, -0.18, 0, TAU)
      ctx.stroke()
    }

    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(-0.18)
    const sweepAngle = (t * 0.28) % TAU
    const sweep = ctx.createLinearGradient(0, 0, Math.cos(sweepAngle) * R, Math.sin(sweepAngle) * R)
    sweep.addColorStop(0, 'rgba(255,255,255,0)')
    sweep.addColorStop(1, `rgba(255,255,255,${(0.25 + impulse * 0.2).toFixed(3)})`)
    ctx.strokeStyle = sweep
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(Math.cos(sweepAngle) * R, Math.sin(sweepAngle) * R)
    ctx.stroke()
    ctx.restore()

    for (const s of streaks) {
      const angle = s.angle + t * s.speed * 0.12
      const radius = R * (s.radius + 0.025 * Math.sin(t * 0.5 + s.phase))
      const x = cx + Math.cos(angle) * radius
      const y = cy + Math.sin(angle) * radius * 0.56
      const alpha = 0.08 + (Math.sin(angle * 2 + t * 0.6) * 0.5 + 0.5) * 0.38 + impulse * 0.25
      ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`
      ctx.beginPath()
      ctx.arc(x, y, s.size, 0, TAU)
      ctx.fill()
    }

    for (let i = 0; i < 32; i++) {
      const angle = (i / 32) * TAU
      const r1 = R * 0.98
      const r2 = r1 + (i % 4 === 0 ? 16 : 7)
      ctx.strokeStyle = `rgba(255,255,255,${(i % 4 === 0 ? 0.28 : 0.12) + impulse * 0.15})`
      ctx.beginPath()
      ctx.moveTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1 * 0.56)
      ctx.lineTo(cx + Math.cos(angle) * r2, cy + Math.sin(angle) * r2 * 0.56)
      ctx.stroke()
    }

    const beamX = cx + Math.sin(t * 0.45) * R * 0.34
    const beam = ctx.createLinearGradient(beamX, 0, beamX, h)
    beam.addColorStop(0, 'rgba(255,255,255,0)')
    beam.addColorStop(0.5, `rgba(255,255,255,${(0.16 + impulse * 0.18).toFixed(3)})`)
    beam.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.strokeStyle = beam
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(beamX, 0)
    ctx.lineTo(beamX, h)
    ctx.stroke()

    if (impulse > 0.01) {
      const radius = R * (0.2 + (1 - impulse) * 1.5)
      ctx.strokeStyle = `rgba(255,255,255,${(impulse * 0.24).toFixed(3)})`
      ctx.beginPath()
      ctx.ellipse(cx, cy, radius, radius * 0.56, -0.18, 0, TAU)
      ctx.stroke()
    }

    if (input.click > 0.01) {
      const radius = 18 + (1 - input.click) * 100
      ctx.strokeStyle = `rgba(255,255,255,${(input.click * 0.5).toFixed(3)})`
      ctx.beginPath()
      ctx.arc(cx, cy, radius, 0, TAU)
      ctx.stroke()
    }
  }
}

export function CaptureFieldCanvas({ className = '' }: { className?: string }) {
  const draw = useMemo(() => createCaptureField(), [])
  const ref = useSceneCanvas(draw, { reducedTime: 6.2 })
  return <canvas ref={ref} aria-hidden="true" className={className} />
}

export function ApertureFieldCanvas({
  className = '',
  dark = true,
}: {
  className?: string
  dark?: boolean
}) {
  const draw = useMemo(() => createApertureField(dark), [dark])
  const ref = useSceneCanvas(draw, { reducedTime: 5.2 })
  return <canvas ref={ref} aria-hidden="true" className={className} />
}

export function LocalCoreFieldCanvas({
  className = '',
  dark = false,
}: {
  className?: string
  dark?: boolean
}) {
  const draw = useMemo(() => createLocalCoreField(dark), [dark])
  const ref = useSceneCanvas(draw, { reducedTime: 6.4 })
  return <canvas ref={ref} aria-hidden="true" className={className} />
}

export function SignalFieldCanvas({ className = '' }: { className?: string }) {
  const draw = useMemo(() => createSignalField(), [])
  const ref = useSceneCanvas(draw, { reducedTime: 5.1 })
  return <canvas ref={ref} aria-hidden="true" className={className} />
}

export { smoothstep }
