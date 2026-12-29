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

  }
}

/* ------------------------------------------------------------------ */
/* Hero backdrop — ink eclipse + warped capture field on paper         */
/* ------------------------------------------------------------------ */

function createHeroBackdropField(): SceneDraw {
  const rand = mulberry32(7712)
  const dust = Array.from({ length: 280 }, () => ({
    angle: rand() * TAU,
    radius: 0.12 + Math.pow(rand(), 0.72) * 0.9,
    speed: 0.08 + rand() * 0.2,
    size: 0.45 + rand() * 1.25,
    phase: rand() * TAU,
  }))
  const plumes = Array.from({ length: 5 }, () => ({
    angle: rand() * TAU,
    radius: 0.18 + rand() * 0.22,
    size: 0.22 + rand() * 0.16,
    speed: 0.035 + rand() * 0.04,
  }))

  return (ctx, w, h, t, dt, input) => {
    void dt
    ctx.clearRect(0, 0, w, h)
    const wide = w >= 980
    const cx = w * (wide ? 0.73 : 0.5)
    const cy = h * (wide ? 0.54 : 0.68)
    const R = Math.min(w, h) * (wide ? 0.84 : 0.62)
    const focusX = cx + Math.sin(t * 0.21) * w * 0.22
    const focusY = cy + Math.cos(t * 0.17) * h * 0.12
    const impulse = input.impulse
    const click = input.click

    // Slow ink plumes behind the stage: the page feels like it is bleeding into a capture field.
    for (const plume of plumes) {
      const angle = plume.angle + t * plume.speed
      const x = cx + Math.cos(angle) * R * plume.radius
      const y = cy + Math.sin(angle) * R * (plume.radius * 0.62)
      const pr = R * plume.size * (1 + impulse * 0.08)
      const g = ctx.createRadialGradient(x, y, 0, x, y, pr)
      g.addColorStop(0, `rgba(11,11,11,${(0.1 + impulse * 0.04).toFixed(3)})`)
      g.addColorStop(0.55, 'rgba(11,11,11,0.035)')
      g.addColorStop(1, 'rgba(11,11,11,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(x, y, pr, 0, TAU)
      ctx.fill()
    }

    // Vignette-like eclipse halo centered behind the stage.
    const eclipse = ctx.createRadialGradient(cx, cy, R * 0.03, cx, cy, R * 0.9)
    eclipse.addColorStop(0, `rgba(11,11,11,${(0.46 + impulse * 0.16).toFixed(3)})`)
    eclipse.addColorStop(0.34, `rgba(11,11,11,${(0.23 + impulse * 0.08).toFixed(3)})`)
    eclipse.addColorStop(0.68, 'rgba(11,11,11,0.075)')
    eclipse.addColorStop(1, 'rgba(11,11,11,0)')
    ctx.fillStyle = eclipse
    ctx.fillRect(0, 0, w, h)

    // Giant observatory ring + tick marks rotating around the stage.
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(t * 0.035 + impulse * 0.18)
    ctx.strokeStyle = `rgba(11,11,11,${(0.22 + impulse * 0.22).toFixed(3)})`
    ctx.lineWidth = 1
    ctx.setLineDash([2, 11])
    ctx.beginPath()
    ctx.arc(0, 0, R * 0.62, 0, TAU)
    ctx.stroke()
    ctx.setLineDash([])
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * TAU
      const major = i % 10 === 0
      const r1 = R * 0.62
      const r2 = r1 + (major ? R * 0.032 : R * 0.013)
      ctx.strokeStyle = `rgba(11,11,11,${(major ? 0.28 : 0.11) + impulse * 0.15})`
      ctx.beginPath()
      ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1)
      ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2)
      ctx.stroke()
    }
    ctx.strokeStyle = `rgba(11,11,11,${(0.1 + impulse * 0.18).toFixed(3)})`
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(0, 0, R * 0.58, 0, TAU)
    ctx.stroke()
    ctx.restore()

    // Warped topographic contour field: 36 rings bending toward the pointer and pulsing on input.
    const rings = 36
    const steps = 72
    for (let i = 0; i < rings; i++) {
      const baseR = R * (0.16 + i * 0.034)
      const major = i % 6 === 0
      const alpha = (major ? 0.25 : 0.1) * (0.78 + 0.22 * Math.sin(t * 0.35 + i * 0.4)) * (1 + impulse * 0.5)
      ctx.strokeStyle = `rgba(11,11,11,${alpha.toFixed(3)})`
      ctx.lineWidth = major ? 1.1 : 0.7
      ctx.beginPath()
      for (let s = 0; s <= steps; s++) {
        const a = (s / steps) * TAU
        const x0 = cx + Math.cos(a) * baseR
        const y0 = cy + Math.sin(a) * baseR * 0.86
        const dx = x0 - focusX
        const dy = y0 - focusY
        const d = Math.hypot(dx, dy) + 40
        const pull = (R * 0.075) / (d / (R * 0.42) + 0.55) * (1 + impulse * 1.7)
        const ripple = Math.sin(a * 5 + baseR * 0.045 - t * 1.35) * (1.6 + impulse * 11)
        const wx = x0 - (dx / d) * pull * 0.36 + (dx / d) * ripple
        const wy = y0 - (dy / d) * pull * 0.36 + (dy / d) * ripple * 0.8
        if (s === 0) ctx.moveTo(wx, wy)
        else ctx.lineTo(wx, wy)
      }
      ctx.closePath()
      ctx.stroke()
    }

    // A slow scanner beam gives the hero an eerie, precise instrument feel.
    const sweep = ((t * 0.045 + 0.12) % 1) * 1.18 - 0.09
    const sx = w * sweep
    const beam = ctx.createLinearGradient(sx - 70, 0, sx + 70, 0)
    beam.addColorStop(0, 'rgba(11,11,11,0)')
    beam.addColorStop(0.5, `rgba(11,11,11,${(0.07 + impulse * 0.1).toFixed(3)})`)
    beam.addColorStop(1, 'rgba(11,11,11,0)')
    ctx.fillStyle = beam
    ctx.fillRect(sx - 70, 0, 140, h)
    ctx.strokeStyle = `rgba(11,11,11,${(0.28 + impulse * 0.35).toFixed(3)})`
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(sx, 0)
    ctx.lineTo(sx, h)
    ctx.stroke()

    // Ink dust spiraling into the field.
    ctx.lineCap = 'round'
    const boost = 1 + impulse * 1.1
    for (const mote of dust) {
      const angle = mote.angle + t * mote.speed * 0.35 * boost
      const radius = R * mote.radius * (1 + 0.025 * Math.sin(t * 0.4 + mote.phase))
      const x = cx + Math.cos(angle) * radius
      const y = cy + Math.sin(angle) * radius * 0.86
      const prevAngle = angle - 0.07 * mote.speed * boost
      const px0 = cx + Math.cos(prevAngle) * radius
      const py0 = cy + Math.sin(prevAngle) * radius * 0.86
      const near = Math.max(0, 1 - Math.hypot(x - focusX, y - focusY) / (R * 0.55))
      const alpha = 0.1 + near * 0.44 + impulse * 0.14
      ctx.strokeStyle = `rgba(11,11,11,${Math.min(0.8, alpha).toFixed(3)})`
      ctx.lineWidth = mote.size * (0.55 + near * 0.75)
      ctx.beginPath()
      ctx.moveTo(px0, py0)
      ctx.lineTo(x, y)
      ctx.stroke()
    }

    if (impulse > 0.01) {
      const radius = 30 + (1 - impulse) * Math.max(w, h) * 0.82
      ctx.strokeStyle = `rgba(11,11,11,${(impulse * 0.42).toFixed(3)})`
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.arc(cx, cy, radius, 0, TAU)
      ctx.stroke()
      ctx.strokeStyle = `rgba(11,11,11,${(impulse * 0.2).toFixed(3)})`
      ctx.beginPath()
      ctx.arc(cx, cy, radius * 0.7, 0, TAU)
      ctx.stroke()
    }
    if (click > 0.01) {
      const radius = 14 + (1 - click) * 96
      ctx.strokeStyle = `rgba(11,11,11,${(click * 0.34).toFixed(3)})`
      ctx.lineWidth = 1.2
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

export function HeroBackdropCanvas({ className = '' }: { className?: string }) {
  const draw = useMemo(() => createHeroBackdropField(), [])
  const ref = useSceneCanvas(draw, { reducedTime: 4.4 })
  return <canvas ref={ref} aria-hidden="true" className={className} />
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

export function SignalFieldCanvas({ className = '' }: { className?: string }) {
  const draw = useMemo(() => createSignalField(), [])
  const ref = useSceneCanvas(draw, { reducedTime: 5.1 })
  return <canvas ref={ref} aria-hidden="true" className={className} />
}

export { smoothstep }
