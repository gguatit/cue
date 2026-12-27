import { useEffect, useRef } from 'react'

export type Pointer = { x: number; y: number; active: boolean }
export type MotionInput = {
  pointer: Pointer
  impulse: number
  click: number
  doubleClick: number
  press: number
  velocity: { x: number; y: number }
  wheel: { x: number; y: number }
}
export type SceneDraw = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  dt: number,
  input: MotionInput,
) => void

export const TAU = Math.PI * 2

export function mulberry32(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

export function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  return Boolean(
    target.closest('input, textarea, select, [contenteditable="true"], [data-native-scroll]'),
  )
}

export function useAmbientMotion() {
  useEffect(() => {
    const root = document.documentElement
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    let raf = 0
    let lastPointer: PointerEvent | null = null

    const setPointerVars = (event: PointerEvent) => {
      root.style.setProperty('--lp-mx', `${event.clientX.toFixed(1)}px`)
      root.style.setProperty('--lp-my', `${event.clientY.toFixed(1)}px`)
      root.style.setProperty('--lp-nx', (event.clientX / Math.max(1, window.innerWidth)).toFixed(4))
      root.style.setProperty('--lp-ny', (event.clientY / Math.max(1, window.innerHeight)).toFixed(4))
      const card = event.target instanceof Element
        ? event.target.closest<HTMLElement>('.lp-card-lift')
        : null
      if (card) {
        const rect = card.getBoundingClientRect()
        card.style.setProperty('--sx', `${(event.clientX - rect.left).toFixed(1)}px`)
        card.style.setProperty('--sy', `${(event.clientY - rect.top).toFixed(1)}px`)
      }
    }

    const onMove = (event: PointerEvent) => {
      lastPointer = event
      if (reduced) {
        setPointerVars(event)
        return
      }
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        if (lastPointer) setPointerVars(lastPointer)
      })
    }
    const onLeave = () => {
      root.style.setProperty('--lp-mx', '50vw')
      root.style.setProperty('--lp-my', '30vh')
      root.style.setProperty('--lp-nx', '0.5')
      root.style.setProperty('--lp-ny', '0.5')
    }

    root.style.setProperty('--lp-mx', '50vw')
    root.style.setProperty('--lp-my', '30vh')
    root.style.setProperty('--lp-nx', '0.5')
    root.style.setProperty('--lp-ny', '0.5')
    window.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('pointerleave', onLeave)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerleave', onLeave)
    }
  }, [])
}

export function useSceneCanvas(
  draw: SceneDraw,
  options: {
    reducedTime?: number
    keyReactive?: boolean
    clickReactive?: boolean
    continuous?: boolean
  } = {},
) {
  const ref = useRef<HTMLCanvasElement>(null)
  const {
    reducedTime = 5,
    keyReactive = true,
    clickReactive = true,
    continuous = false,
  } = options

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    const pointer: Pointer = { x: 0, y: 0, active: false }
    const target: Pointer = { x: 0, y: 0, active: false }
    const rawVelocity = { x: 0, y: 0 }
    const motion: MotionInput = {
      pointer,
      impulse: 0,
      click: 0,
      doubleClick: 0,
      press: 0,
      velocity: { x: 0, y: 0 },
      wheel: { x: 0, y: 0 },
    }

    let raf = 0
    let w = 0
    let h = 0
    let visible = continuous
    let last = performance.now()
    const start = performance.now()
    let lastMoveAt = 0
    let lastTargetX = 0
    let lastTargetY = 0
    let pointerDown = false
    let pointerDownAt = 0
    let lastClickAt = 0
    let lastClickX = 0
    let lastClickY = 0

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      if (rect.width < 1 || rect.height < 1) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      w = rect.width
      h = rect.height
      if (!pointer.active && target.x === 0 && target.y === 0) {
        pointer.x = w * 0.5
        pointer.y = h * 0.42
        target.x = pointer.x
        target.y = pointer.y
      }
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (reduced) {
        try {
          draw(ctx, w, h, reducedTime, 0, motion)
        } catch {
          // A single draw error must not leave the canvas blank forever.
        }
      }
    }

    const frame = (now: number) => {
      raf = 0
      if (reduced) return
      if (!document.hidden && (continuous || visible)) {
        const dt = Math.min(0.045, Math.max(0, (now - last) / 1000))
        last = now
        const ease = 1 - Math.exp(-dt * 5.4)
        pointer.x += (target.x - pointer.x) * ease
        pointer.y += (target.y - pointer.y) * ease
        pointer.active = target.active
        const easeV = 1 - Math.exp(-dt * 6.5)
        motion.velocity.x += (rawVelocity.x - motion.velocity.x) * easeV
        motion.velocity.y += (rawVelocity.y - motion.velocity.y) * easeV
        const velDecay = Math.exp(-dt * 10)
        rawVelocity.x *= velDecay
        rawVelocity.y *= velDecay
        if (Math.abs(motion.velocity.x) < 0.001) motion.velocity.x = 0
        if (Math.abs(motion.velocity.y) < 0.001) motion.velocity.y = 0

        const holdTarget = pointerDown && now - pointerDownAt > 260 ? 1 : 0
        const pressEase = 1 - Math.exp(-dt * (holdTarget ? 5.5 : 3.2))
        motion.press += (holdTarget - motion.press) * pressEase
        if (motion.press < 0.004) motion.press = 0

        const decay = Math.exp(-dt * 2.2)
        motion.impulse *= decay
        motion.click *= Math.exp(-dt * 3.2)
        motion.doubleClick *= Math.exp(-dt * 1.7)
        const wheelDecay = Math.exp(-dt * 2.8)
        motion.wheel.x *= wheelDecay
        motion.wheel.y *= wheelDecay
        if (motion.impulse < 0.004) motion.impulse = 0
        if (motion.click < 0.004) motion.click = 0
        if (motion.doubleClick < 0.004) motion.doubleClick = 0
        if (Math.abs(motion.wheel.x) < 0.004) motion.wheel.x = 0
        if (Math.abs(motion.wheel.y) < 0.004) motion.wheel.y = 0
        try {
          draw(ctx, w, h, (now - start) / 1000, dt, motion)
        } catch {
          // Keep the animation loop alive even if one frame fails.
        }
      } else {
        last = now
      }
      if (continuous || (visible && !document.hidden)) {
        raf = requestAnimationFrame(frame)
      }
    }

    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    resize()

    const io = continuous
      ? null
      : new IntersectionObserver(
          (entries) => {
            visible = Boolean(entries[0]?.isIntersecting)
            if (visible && !reduced && !raf && !document.hidden) {
              last = performance.now()
              raf = requestAnimationFrame(frame)
            }
          },
          { threshold: 0.01 },
        )
    io?.observe(canvas)

    const updatePointer = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      const inside =
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom
      if (inside) {
        const nx = event.clientX - rect.left
        const ny = event.clientY - rect.top
        const now = performance.now()
        const cw = Math.max(1, rect.width)
        const ch = Math.max(1, rect.height)
        if (target.active && lastMoveAt > 0) {
          const elapsed = Math.max(0.008, (now - lastMoveAt) / 1000)
          const vx = (nx - lastTargetX) / cw / elapsed
          const vy = (ny - lastTargetY) / ch / elapsed
          const speed = Math.hypot(vx, vy)
          const cap = speed > 5 ? 5 / speed : 1
          rawVelocity.x = vx * cap
          rawVelocity.y = vy * cap
        }
        lastMoveAt = now
        lastTargetX = nx
        lastTargetY = ny
        target.x = nx
        target.y = ny
        target.active = true
      } else {
        target.active = false
        rawVelocity.x = 0
        rawVelocity.y = 0
        lastMoveAt = 0
      }
    }
    const wake = () => {
      if (reduced || document.hidden || !(continuous || visible)) return
      if (raf) return
      last = performance.now()
      raf = requestAnimationFrame(frame)
    }
    const onPointerMove = (event: PointerEvent) => {
      updatePointer(event)
      if (continuous) wake()
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!clickReactive || isTypingTarget(event.target)) return
      updatePointer(event)
      const rect = canvas.getBoundingClientRect()
      if (
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom
      ) {
        const now = performance.now()
        if (
          lastClickAt > 0 &&
          now - lastClickAt < 320 &&
          Math.hypot(event.clientX - lastClickX, event.clientY - lastClickY) < 32
        ) {
          motion.doubleClick = 1
          motion.click = 0
          lastClickAt = 0
        } else {
          motion.click = 1
          lastClickAt = now
          lastClickX = event.clientX
          lastClickY = event.clientY
        }
        pointerDown = true
        pointerDownAt = now
      }
    }
    const onPointerUp = () => {
      pointerDown = false
    }
    const onWheel = (event: WheelEvent) => {
      if (isTypingTarget(event.target)) return
      motion.wheel.x = Math.max(-1.2, Math.min(1.2, motion.wheel.x + event.deltaX / 360))
      motion.wheel.y = Math.max(-1.2, Math.min(1.2, motion.wheel.y + event.deltaY / 360))
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (!keyReactive || event.repeat || isTypingTarget(event.target)) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Escape'].includes(event.key)) return
      motion.impulse = 1
    }
    const onVisibility = () => {
      wake()
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerdown', onPointerDown, { passive: true })
    window.addEventListener('pointerup', onPointerUp, { passive: true })
    window.addEventListener('pointercancel', onPointerUp, { passive: true })
    window.addEventListener('wheel', onWheel, { passive: true })
    window.addEventListener('keydown', onKeyDown)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', onVisibility)
    if (!reduced) raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io?.disconnect()
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', onVisibility)
    }
  }, [draw, reducedTime, keyReactive, clickReactive])

  return ref
}
