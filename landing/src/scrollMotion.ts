import { useEffect } from 'react'

// Lightweight wheel inertia: no dependency, native keyboard/touch/scrollbar stays intact.
export function useSmoothScroll() {
  useEffect(() => {
    const root = document.documentElement
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const finePointer = window.matchMedia?.('(pointer: fine)').matches

    const updateProgress = () => {
      const max = root.scrollHeight - window.innerHeight
      const value = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0
      root.style.setProperty('--lp-scroll-progress', value.toFixed(4))
    }
    updateProgress()
    window.addEventListener('scroll', updateProgress, { passive: true })
    window.addEventListener('resize', updateProgress)

    if (reduced || !finePointer) {
      return () => {
        window.removeEventListener('scroll', updateProgress)
        window.removeEventListener('resize', updateProgress)
      }
    }

    const maxScroll = () => Math.max(0, root.scrollHeight - window.innerHeight)
    let target = window.scrollY
    let current = window.scrollY
    let raf = 0
    let active = false
    let expected = window.scrollY

    const jump = (top: number) => {
      expected = top
      window.scrollTo({ top, behavior: 'instant' as ScrollBehavior })
    }

    const tick = () => {
      const diff = target - current
      if (Math.abs(diff) < 0.35) {
        current = target
        jump(Math.round(current))
        active = false
        raf = 0
        return
      }
      current += diff * 0.08
      jump(Math.round(current))
      raf = requestAnimationFrame(tick)
    }

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) return
      const targetEl = event.target instanceof Element ? event.target : null
      if (targetEl?.closest('input, select, textarea, [data-native-scroll]')) return
      const unit = event.deltaMode === 1 ? 28 : event.deltaMode === 2 ? window.innerHeight : 1
      const dx = event.deltaX * unit
      const dy = event.deltaY * unit
      if (!dy || Math.abs(dx) > Math.abs(dy)) return
      const max = maxScroll()
      if (max <= 0) return
      event.preventDefault()
      if (!active) current = window.scrollY
      target = Math.max(0, Math.min(max, target + dy))
      if (!active) {
        active = true
        raf = requestAnimationFrame(tick)
      }
    }

    const onScroll = () => {
      const y = window.scrollY
      if (active && Math.abs(y - expected) <= 2) return
      active = false
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      target = y
      current = y
      expected = y
    }
    const onResize = () => {
      const max = maxScroll()
      target = Math.min(target, max)
      current = Math.min(current, max)
    }

    window.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', updateProgress)
      window.removeEventListener('resize', updateProgress)
      if (raf) cancelAnimationFrame(raf)
      root.style.removeProperty('--lp-scroll-progress')
    }
  }, [])
}
