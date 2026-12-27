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
/* Global thin-line field — wraps the entire site                       */
/* ------------------------------------------------------------------ */

function createGlobalLineField(): SceneDraw {
  const rand = mulberry32(27188)
  const cols = 19
  const rows = 19
  const particles: Array<{
    x: number
    y: number
    hx: number
    hy: number
    speed: number
    size: number
    phase: number
    vx: number
    vy: number
    ambient: boolean
    response: number
  }> = []
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const jitterX = (rand() - 0.5) * 0.64
      const jitterY = (rand() - 0.5) * 0.64
      const hx = (gx + 0.5 + jitterX) / cols
      const hy = (gy + 0.5 + jitterY) / rows
      const seedAngle = rand() * TAU
      particles.push({
        x: hx,
        y: hy,
        hx,
        hy,
        speed: 0.16 + rand() * 0.2,
        size: 0.72 + rand() * 0.9,
        phase: rand() * TAU,
        vx: Math.cos(seedAngle) * 0.16,
        vy: Math.sin(seedAngle) * 0.16,
        ambient: rand() < 0.35,
        response: 0.55 + rand() * 0.45,
      })
    }
  }
  let bandYPhase = 0.5
  let bandXPhase = 0.5
  let lagX = 0.5
  let lagY = 0.48

  return (ctx, w, h, t, dt, input) => {
    ctx.clearRect(0, 0, w, h)
    const minDim = Math.min(w, h)
    const ptr = input.pointer
    const pnx = ptr.active ? ptr.x / w : 0.5 + Math.sin(t * 0.33) * 0.22
    const pny = ptr.active ? ptr.y / h : 0.48 + Math.cos(t * 0.27) * 0.16
    const px = pnx * w
    const py = pny * h
    const impulse = input.impulse
    const press = input.press
    const click = input.click
    const doubleClick = input.doubleClick
    const vel = input.velocity
    const swipe = Math.min(1.4, Math.hypot(vel.x, vel.y))
    const wheel = input.wheel
    const wheelY = Math.min(1, Math.abs(wheel.y))
    const wheelX = Math.min(1, Math.abs(wheel.x))

    if (dt > 0) {
      const follow = 1 - Math.exp(-dt * 1.9)
      lagX += (pnx - lagX) * follow
      lagY += (pny - lagY) * follow
      if (Math.abs(wheel.y) > 0.004) {
        bandYPhase = (bandYPhase + wheel.y * dt * 0.95 + 1) % 1
      }
      if (Math.abs(wheel.x) > 0.004) {
        bandXPhase = (bandXPhase + wheel.x * dt * 0.95 + 1) % 1
      }
    }
    const bandY = bandYPhase * h
    const bandX = bandXPhase * w
    const bandSpanY = Math.max(90, h * 0.13)
    const bandSpanX = Math.max(90, w * 0.13)
    const steer = dt > 0 ? 1 - Math.exp(-dt * 2.35) : 0
    const maxSpeed = 0.62

    for (const dot of particles) {
      const resp = dot.ambient ? 0 : dot.response

      // Continuous left-to-right current with a gentle zero-mean wave.
      const flowWave = 0.94 + 0.24 * Math.sin(dot.hy * 8.5 + t * 0.36 + dot.phase * 0.4)
      let tvx = dot.speed * flowWave
      let tvy =
        dot.speed *
          (0.78 * Math.sin(dot.x * 3.8 + t * 0.32 + dot.phase) +
            0.5 * Math.cos(dot.hy * 6.4 - t * 0.26)) +
        (dot.hy - dot.y) * (dot.ambient ? 1.15 : 1.45)

      if (resp > 0) {
        const dx = dot.x - pnx
        const dy = dot.y - pny
        const dist = Math.sqrt(dx * dx + dy * dy) + 0.02

        // Soft trailing vortex around the lagged pointer.
        const ldx = dot.x - lagX
        const ldy = dot.y - lagY
        const lagDist = Math.sqrt(ldx * ldx + ldy * ldy) + 0.02
        const followField = Math.exp(-lagDist * lagDist * 6) * resp
        tvx += (-ldy / lagDist) * 0.88 * followField
        tvy += (ldx / lagDist) * 0.88 * followField

        if (press > 0.01) {
          const hold = press * Math.exp(-dist * dist * 15) * resp
          tvx += (-dy / dist) * 1.2 * hold - (dx / dist) * 0.22 * hold
          tvy += (dx / dist) * 1.2 * hold - (dy / dist) * 0.22 * hold
        }

        if (doubleClick > 0.01) {
          const implode = doubleClick * Math.exp(-dist * dist * 20) * resp
          tvx += (-dy / dist) * 0.9 * implode - (dx / dist) * 1.2 * implode
          tvy += (dx / dist) * 0.9 * implode - (dy / dist) * 1.2 * implode
        }

        if (click > 0.01) {
          const ripple = click * Math.exp(-dist * dist * 26) * resp
          tvx += (dx / dist) * 1.0 * ripple
          tvy += (dy / dist) * 1.0 * ripple
        }
      }

      if (dt > 0) {
        dot.vx += (tvx - dot.vx) * steer
        dot.vy += (tvy - dot.vy) * steer
        const speed = Math.hypot(dot.vx, dot.vy)
        if (speed > maxSpeed) {
          dot.vx = (dot.vx / speed) * maxSpeed
          dot.vy = (dot.vy / speed) * maxSpeed
        }
        const localBoost = dot.ambient ? 1 + impulse * 0.18 : 1 + impulse * 0.35
        dot.x += dot.vx * dt * localBoost
        dot.y += dot.vy * dt * localBoost
        if (dot.x > 1.05) dot.x -= 1.1
        else if (dot.x < -0.05) dot.x += 1.1
        if (dot.y < 0.012) {
          dot.y = 0.012
          dot.vy = Math.abs(dot.vy) * 0.25
        } else if (dot.y > 0.988) {
          dot.y = 0.988
          dot.vy = -Math.abs(dot.vy) * 0.25
        }
      }
    }

    ctx.lineCap = 'round'
    for (const dot of particles) {
      const x = dot.x * w
      const y = dot.y * h
      const d = Math.hypot(dot.x - pnx, dot.y - pny)
      const near = Math.exp(-d * d * 9)
      const edge = Math.min(1, Math.max(0, Math.min(dot.x, 1 - dot.x, dot.y, 1 - dot.y) / 0.04))
      const twinkle = 0.9 + 0.1 * Math.sin(t * 0.42 + dot.phase)
      const inBandY = wheelY * Math.exp(-(((y - bandY) / bandSpanY) ** 2))
      const inBandX = wheelX * Math.exp(-(((x - bandX) / bandSpanX) ** 2))
      const band = Math.min(1, inBandY + inBandX)
      const speed = Math.hypot(dot.vx, dot.vy) || 0.06
      const dirX = dot.vx / speed
      const dirY = dot.vy / speed
      const sweepLen =
        1 +
        Math.min(1.25, speed * 2.4) +
        press * near * 0.34 +
        doubleClick * near * 0.42 +
        click * near * 0.26 +
        swipe * near * 0.2 +
        band * 0.1
      const len = Math.max(9, (0.012 + dot.speed * 0.058) * minDim) * Math.min(2.2, sweepLen)
      const curve = Math.sin(t * 0.5 + dot.phase) * len * 0.24
      const tailX = x - dirX * len
      const tailY = y - dirY * len
      const midX = (x + tailX) * 0.5 - dirY * curve
      const midY = (y + tailY) * 0.5 + dirX * curve
      const alpha =
        (0.16 +
          near * 0.22 +
          impulse * 0.06 +
          press * near * 0.13 +
          doubleClick * near * 0.14 +
          click * near * 0.11 +
          swipe * near * 0.035 +
          band * 0.06) *
        twinkle *
        edge
      const width =
        dot.size * (0.94 + near * 0.72 + press * near * 0.22 + doubleClick * near * 0.2 + band * 0.16)
      if (near > 0.12) {
        ctx.strokeStyle = `rgba(255,255,255,${(Math.min(0.92, alpha) * 0.16).toFixed(3)})`
        ctx.lineWidth = width * 2.5
        ctx.beginPath()
        ctx.moveTo(tailX, tailY)
        ctx.quadraticCurveTo(midX, midY, x, y)
        ctx.stroke()
      }
      ctx.strokeStyle = `rgba(255,255,255,${Math.min(0.92, alpha).toFixed(3)})`
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.moveTo(tailX, tailY)
      ctx.quadraticCurveTo(midX, midY, x, y)
      ctx.stroke()
    }

    // Wheel scan bands — soft gradients only.
    if (wheelY > 0.02) {
      const a = smoothstep(0, 0.45, wheelY) * 0.2
      const grad = ctx.createLinearGradient(0, bandY - bandSpanY, 0, bandY + bandSpanY)
      grad.addColorStop(0, 'rgba(255,255,255,0)')
      grad.addColorStop(0.5, `rgba(255,255,255,${a.toFixed(3)})`)
      grad.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.strokeStyle = grad
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(0, bandY)
      ctx.lineTo(w, bandY)
      ctx.stroke()
    }
    if (wheelX > 0.02) {
      const a = smoothstep(0, 0.45, wheelX) * 0.17
      const grad = ctx.createLinearGradient(bandX - bandSpanX, 0, bandX + bandSpanX, 0)
      grad.addColorStop(0, 'rgba(255,255,255,0)')
      grad.addColorStop(0.5, `rgba(255,255,255,${a.toFixed(3)})`)
      grad.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.strokeStyle = grad
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(bandX, 0)
      ctx.lineTo(bandX, h)
      ctx.stroke()
    }

    // Click ripple — ease in and out with a sine envelope.
    if (click > 0.015) {
      const p = clamp01(1 - click)
      const env = Math.sin(p * Math.PI)
      const radius = 12 + p * Math.min(96, minDim * 0.15)
      ctx.lineWidth = 1.1
      ctx.strokeStyle = `rgba(255,255,255,${(env * 0.32).toFixed(3)})`
      ctx.beginPath()
      ctx.arc(px, py, radius, 0, TAU)
      ctx.stroke()
      ctx.strokeStyle = `rgba(255,255,255,${(env * 0.15).toFixed(3)})`
      ctx.beginPath()
      ctx.arc(px, py, radius * 0.66, 0, TAU)
      ctx.stroke()
    }

    // Double-click implosion — slow arcs easing in and collapsing gently.
    if (doubleClick > 0.015) {
      const p = clamp01(1 - doubleClick)
      const env = Math.sin(p * Math.PI)
      const baseR = Math.min(132, minDim * 0.2)
      for (let i = 0; i < 3; i++) {
        const radius = baseR * (1 - p * 0.55) * (1 - i * 0.2)
        const rot = t * 0.28 - p * 1.4 + i * 0.9
        ctx.strokeStyle = `rgba(255,255,255,${(env * (0.3 - i * 0.07)).toFixed(3)})`
        ctx.lineWidth = 1.05
        ctx.beginPath()
        ctx.arc(px, py, radius, rot, rot + 1.75 + i * 0.18)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(px, py, radius, rot + Math.PI, rot + Math.PI + 1.75 + i * 0.18)
        ctx.stroke()
      }
    }

    // Press-and-hold vortex arcs.
    if (press > 0.02) {
      const hold = smoothstep(0, 0.5, press)
      for (let i = 0; i < 3; i++) {
        const radius = 30 + i * 15
        const rot = t * (0.42 + i * 0.15) + i * 1.7
        ctx.strokeStyle = `rgba(255,255,255,${(hold * (0.25 - i * 0.055)).toFixed(3)})`
        ctx.lineWidth = 1
        ctx.setLineDash([3, 9])
        ctx.beginPath()
        ctx.arc(px, py, radius, rot, rot + Math.PI * 1.1)
        ctx.stroke()
        ctx.setLineDash([])
      }
      ctx.fillStyle = `rgba(255,255,255,${(hold * 0.42).toFixed(3)})`
      ctx.beginPath()
      ctx.arc(px, py, 1.8 + hold * 0.8, 0, TAU)
      ctx.fill()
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
/* Scene 03 — Local core field (privacy panel background)             */
/* ------------------------------------------------------------------ */

function createLocalCoreField(dark: boolean): SceneDraw {
  const tint = dark ? '255,255,255' : '11,11,11'
  const rand = mulberry32(9831)
  const stars = Array.from({ length: 110 }, () => ({
    x: rand(),
    y: rand(),
    r: 0.3 + rand() * 1.05,
    a: 0.1 + rand() * 0.42,
    tw: rand() * TAU,
  }))
  const disk = Array.from({ length: 420 }, () => ({
    angle: rand() * TAU,
    rf: 0.32 + Math.pow(rand(), 1.35) * 0.68,
    speed: 0.55 + rand() * 0.9,
    size: 0.4 + rand() * 1.2,
    phase: rand() * TAU,
  }))
  const ribbons = Array.from({ length: 11 }, (_, i) => ({
    rf: 0.32 + (i / 10) * 0.68,
    width: 0.5 + rand() * 1.15,
    alpha: 0.14 + rand() * 0.26,
    phase: rand() * TAU,
  }))
  const dopplerGradient = (
    ctx: CanvasRenderingContext2D,
    cx: number,
    rx: number,
    alpha: number,
  ) => {
    const g = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0)
    g.addColorStop(0, `rgba(${tint},${alpha})`)
    g.addColorStop(0.28, `rgba(${tint},${alpha * 0.88})`)
    g.addColorStop(0.62, `rgba(${tint},${alpha * 0.42})`)
    g.addColorStop(0.86, `rgba(${tint},${alpha * 0.2})`)
    g.addColorStop(1, `rgba(${tint},${alpha * 0.1})`)
    return g
  }
  let bloom: HTMLCanvasElement | null = null

  return (ctx, w, h, t, dt, input) => {
    void dt
    ctx.clearRect(0, 0, w, h)
    const ptr = input.pointer
    const cx = w * 0.58 + (ptr.active ? (ptr.x - w * 0.58) * 0.035 : 0)
    const cy = h * 0.47 + (ptr.active ? (ptr.y - h * 0.47) * 0.025 : 0)
    const R = Math.min(w, h)
    const impulse = input.impulse
    const boost = 1 + impulse * 0.55

    // Sparse background stars.
    ctx.fillStyle = `rgb(${tint})`
    for (const star of stars) {
      const a = star.a * (0.55 + 0.25 * Math.sin(t * 0.45 + star.tw) + impulse * 0.4)
      ctx.globalAlpha = Math.max(0, a)
      ctx.beginPath()
      ctx.arc(star.x * w, star.y * h, star.r, 0, TAU)
      ctx.fill()
    }
    ctx.globalAlpha = 1

    // Soft ambient light from the accretion disk.
    const halo = ctx.createRadialGradient(cx, cy, R * 0.04, cx, cy, R * 0.52)
    halo.addColorStop(0, `rgba(${tint},${(dark ? 0.12 : 0.08) * boost})`)
    halo.addColorStop(0.34, `rgba(${tint},${(dark ? 0.045 : 0.03) * boost})`)
    halo.addColorStop(1, `rgba(${tint},0)`)
    ctx.fillStyle = halo
    ctx.beginPath()
    ctx.arc(cx, cy, R * 0.52, 0, TAU)
    ctx.fill()

    const horizon = R * 0.118
    const tilt = -0.15 + Math.sin(t * 0.04) * 0.012 + (ptr.active ? (ptr.x - w * 0.58) / w * 0.025 : 0)
    const mainRx = R * 0.49
    const mainRy = mainRx * 0.21
    const cosT = Math.cos(tilt)
    const sinT = Math.sin(tilt)
    const pointOnDisk = (rf: number, angle: number) => {
      const ex = Math.cos(angle) * mainRx * rf
      const ey = Math.sin(angle) * mainRy * rf
      return [cx + ex * cosT - ey * sinT, cy + ex * sinT + ey * cosT] as const
    }

    // Faint far-side half of the disk before the horizon occludes it.
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(tilt)
    ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over'
    for (const rib of ribbons) {
      const pulse = 0.75 + 0.25 * Math.sin(t * 0.35 + rib.phase)
      ctx.strokeStyle = dopplerGradient(ctx, 0, mainRx * rib.rf, rib.alpha * 0.35 * pulse * boost)
      ctx.lineWidth = rib.width
      ctx.beginPath()
      ctx.ellipse(0, 0, mainRx * rib.rf, mainRy * rib.rf, 0, Math.PI * 1.02, Math.PI * 1.98)
      ctx.stroke()
    }
    ctx.restore()

    // Far-side particles.
    ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over'
    for (const mote of disk) {
      const angle = mote.angle + t * mote.speed * 0.26 * boost
      if (Math.sin(angle) >= 0) continue
      const [x, y] = pointOnDisk(mote.rf, angle)
      const [px, py] = pointOnDisk(mote.rf, angle - 0.055 * mote.speed * boost)
      const beam = 0.2 + 0.75 * Math.pow(0.5 + 0.5 * Math.cos(angle - Math.PI), 1.7)
      ctx.strokeStyle = `rgba(${tint},${(beam * 0.2 * (1 - mote.rf * 0.45) * boost).toFixed(3)})`
      ctx.lineWidth = mote.size * 0.8
      ctx.beginPath()
      ctx.moveTo(px, py)
      ctx.lineTo(x, y)
      ctx.stroke()
    }
    ctx.globalCompositeOperation = 'source-over'

    // Event horizon: a true black shadow, no outlined ring.
    const shadow = ctx.createRadialGradient(cx, cy, horizon * 0.72, cx, cy, horizon * 1.04)
    shadow.addColorStop(0, '#000000')
    shadow.addColorStop(0.86, '#000000')
    shadow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = shadow
    ctx.beginPath()
    ctx.arc(cx, cy, horizon * 1.04, 0, TAU)
    ctx.fill()
    ctx.fillStyle = '#000000'
    ctx.beginPath()
    ctx.arc(cx, cy, horizon * 0.97, 0, TAU)
    ctx.fill()

    // Smooth elliptical haze keeps the disk from reading as separate vector lines.
    ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over'
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(tilt)
    ctx.scale(1, 0.24)
    const haze = ctx.createRadialGradient(0, 0, mainRx * 0.1, 0, 0, mainRx * 1.06)
    haze.addColorStop(0, `rgba(${tint},0)`)
    haze.addColorStop(0.26, `rgba(${tint},0)`)
    haze.addColorStop(0.38, `rgba(${tint},${(0.14 * boost).toFixed(3)})`)
    haze.addColorStop(0.64, `rgba(${tint},${(0.06 * boost).toFixed(3)})`)
    haze.addColorStop(1, `rgba(${tint},0)`)
    ctx.fillStyle = haze
    ctx.beginPath()
    ctx.arc(0, 0, mainRx * 1.06, 0, TAU)
    ctx.fill()
    ctx.restore()

    // Lensed underside arc (smaller, dimmer).
    ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over'
    for (const [scale, width, alpha] of [
      [0.9, R * 0.06, 0.035],
      [0.94, R * 0.04, 0.06],
      [0.97, R * 0.025, 0.11],
      [0.995, R * 0.016, 0.22],
      [1.008, R * 0.009, 0.42],
      [1.018, R * 0.005, 0.68],
    ] as const) {
      const lx = R * 0.235 * scale
      const ly = R * 0.145 * scale
      ctx.strokeStyle = dopplerGradient(ctx, cx, lx, alpha * boost)
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.ellipse(cx, cy + R * 0.012, lx, ly, 0, Math.PI * 0.04, Math.PI * 0.96)
      ctx.stroke()
    }

    // Photon ring: razor-thin bright edge with a soft glow.
    for (const [width, alpha] of [
      [R * 0.035, 0.12],
      [R * 0.014, 0.3],
      [R * 0.0045, 0.95],
    ] as const) {
      ctx.strokeStyle = dopplerGradient(ctx, cx, horizon * 1.06, alpha * boost)
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.arc(cx, cy, horizon * 1.06, 0, TAU)
      ctx.stroke()
    }

    // Lensed upper arc: the far side of the disk bent over the shadow.
    for (const [scale, width, alpha] of [
      [0.88, R * 0.12, 0.04],
      [0.93, R * 0.08, 0.07],
      [0.965, R * 0.052, 0.12],
      [0.985, R * 0.032, 0.2],
      [0.998, R * 0.018, 0.34],
      [1.006, R * 0.01, 0.58],
      [1.012, R * 0.005, 0.88],
    ] as const) {
      const lx = R * 0.34 * scale
      const ly = R * 0.24 * scale
      ctx.strokeStyle = dopplerGradient(ctx, cx, lx, alpha * boost)
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.ellipse(cx, cy - R * 0.012, lx, ly, 0, Math.PI * 1.015, Math.PI * 1.985)
      ctx.stroke()
    }

    // Foreground disk ribbons crossing in front of the lower half.
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(tilt)
    for (const rib of ribbons) {
      const pulse = 0.82 + 0.18 * Math.sin(t * 0.42 + rib.phase)
      ctx.strokeStyle = dopplerGradient(ctx, 0, mainRx * rib.rf, rib.alpha * 1.35 * pulse * boost)
      ctx.lineWidth = rib.width
      ctx.beginPath()
      ctx.ellipse(0, 0, mainRx * rib.rf, mainRy * rib.rf, 0, Math.PI * 0.015, Math.PI * 0.985)
      ctx.stroke()
    }
    ctx.restore()

    // Foreground particles with short arc trails.
    for (const mote of disk) {
      const angle = mote.angle + t * mote.speed * 0.26 * boost
      if (Math.sin(angle) < 0) continue
      const [x, y] = pointOnDisk(mote.rf, angle)
      const [px, py] = pointOnDisk(mote.rf, angle - 0.055 * mote.speed * boost)
      const beam = 0.22 + 0.78 * Math.pow(0.5 + 0.5 * Math.cos(angle - Math.PI), 1.7)
      const inner = 1 - mote.rf * 0.38
      const alpha = Math.min(0.95, beam * inner * (0.5 + mote.size * 0.22) * boost)
      ctx.strokeStyle = `rgba(${tint},${alpha.toFixed(3)})`
      ctx.lineWidth = mote.size * 0.85
      ctx.beginPath()
      ctx.moveTo(px, py)
      ctx.lineTo(x, y)
      ctx.stroke()
    }

    // Hot inner edge on the approaching (left) side.
    const hotX = cx - mainRx * 0.34
    const hotY = cy + Math.sin(tilt) * mainRx * 0.34
    const hotspot = ctx.createRadialGradient(hotX, hotY, 0, hotX, hotY, R * 0.2)
    hotspot.addColorStop(0, `rgba(${tint},${(dark ? 0.42 : 0.28) * boost})`)
    hotspot.addColorStop(0.4, `rgba(${tint},${(dark ? 0.14 : 0.08) * boost})`)
    hotspot.addColorStop(1, `rgba(${tint},0)`)
    ctx.fillStyle = hotspot
    ctx.beginPath()
    ctx.arc(hotX, hotY, R * 0.2, 0, TAU)
    ctx.fill()

    // Gravitational wave ripple on keyboard / click impulse.
    if (impulse > 0.01) {
      const radius = horizon * (1.4 + (1 - impulse) * 7.5)
      ctx.strokeStyle = `rgba(${tint},${(impulse * 0.24).toFixed(3)})`
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.ellipse(cx, cy, radius, radius * 0.62, tilt, 0, TAU)
      ctx.stroke()
      const innerRing = horizon * (1.1 + (1 - impulse) * 4.2)
      ctx.strokeStyle = `rgba(${tint},${(impulse * 0.16).toFixed(3)})`
      ctx.beginPath()
      ctx.ellipse(cx, cy, innerRing, innerRing * 0.62, tilt, 0, TAU)
      ctx.stroke()
    }

    // Low-resolution bloom softens the hard vector strokes into real light.
    if (dark) {
      if (!bloom) bloom = document.createElement('canvas')
      const bw = Math.max(1, Math.round(w * 0.34))
      const bh = Math.max(1, Math.round(h * 0.34))
      if (bloom.width !== bw || bloom.height !== bh) {
        bloom.width = bw
        bloom.height = bh
      }
      const bctx = bloom.getContext('2d')
      if (bctx) {
        bctx.clearRect(0, 0, bw, bh)
        bctx.drawImage(ctx.canvas, 0, 0, bw, bh)
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = 0.62 + impulse * 0.18
        ctx.filter = 'blur(5px)'
        ctx.drawImage(bloom, 0, 0, w, h)
        ctx.restore()
      }
    }

    ctx.globalCompositeOperation = 'source-over'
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

export function GlobalLineField({ className = '' }: { className?: string }) {
  const draw = useMemo(() => createGlobalLineField(), [])
  const ref = useSceneCanvas(draw, { reducedTime: 3.2, continuous: true })
  return <canvas ref={ref} aria-hidden="true" className={className} />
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
