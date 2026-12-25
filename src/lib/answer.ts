export const MAX_ANSWER_SLOTS = 9

export function slotFor(label: string): number | null {
  const s = label.trim()
  if (!s) return null
  const digits = s.match(/^\d+/)
  if (digits) {
    const n = Number(digits[0])
    return n >= 1 && n <= MAX_ANSWER_SLOTS ? n : null
  }
  const c = s[0]
  const up = c.toUpperCase()
  const slot = up.charCodeAt(0) - 64
  if (up >= 'A' && up <= 'Z' && slot <= MAX_ANSWER_SLOTS) return slot
  const cc = c.codePointAt(0)!
  if (cc >= 0x2460 && cc <= 0x2460 + MAX_ANSWER_SLOTS - 1) return cc - 0x245f
  return null
}
