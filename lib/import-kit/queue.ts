export type Section = { title: string; text: string }
export type Span = [number, number]

// Keep paragraphs and sentences together when possible. Adjacent spans are
// disjoint: retrying or subdividing a failed request never replays a success.
export function planKit(sections: Section[]) {
  const parts: Section[] = []
  const spans: Span[] = []
  let start = 0, size = 0
  for (const { title, text } of sections) {
    for (let offset = 0; offset < text.length;) {
      const window = text.slice(offset, offset + 800)
      const boundary = Math.max(window.lastIndexOf('\n'), window.lastIndexOf('. '), window.lastIndexOf(' '))
      const len = offset + window.length < text.length && boundary >= 480 ? boundary + 1 : window.length
      const part = { title, text: window.slice(0, len) }
      offset += len
      const cost = JSON.stringify(part).length + 1
      if (parts.length > start && size + cost > 2500) {
        spans.push([start, parts.length])
        start = parts.length
        size = 0
      }
      parts.push(part)
      size += cost
    }
  }
  if (parts.length > start) spans.push([start, parts.length])
  return { parts, spans }
}
export function splitFirst(spans: Span[]): Span[] {
  if (!spans.length) return spans
  const [a,b] = spans[0]
  if (b-a < 2) return spans
  const m = a + Math.floor((b-a)/2)
  return [[a,m],[m,b],...spans.slice(1)]
}
