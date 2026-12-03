export function salesKitHtml(raw: string): string {
  if (/^\s*(?:<!doctype\s+html|<html\b)/i.test(raw)) return raw
  const lines = raw.replace(/\r\n/g, '\n')
  const header = lines.slice(0, lines.indexOf('\n\n')).replace(/\n[ \t]+/g, ' ')
  const match = header.match(/boundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i)
  if (match) {
    for (const part of lines.split('--' + (match[1] || match[2]))) {
      const start = part.indexOf('\n\n')
      if (start < 0 || !/Content-Type:\s*text\/html\b/i.test(part.slice(0, start))) continue
      const body = part.slice(start + 2)
      if (/Content-Transfer-Encoding:\s*quoted-printable/i.test(part.slice(0, start))) {
        return body.replace(/=\n/g, '').replace(/(?:=[\da-f]{2})+/gi, bytes =>
          new TextDecoder().decode(Uint8Array.from(bytes.slice(1).split('='), hex => parseInt(hex, 16)))
        )
      }
      if (/Content-Transfer-Encoding:\s*base64/i.test(part.slice(0, start))) {
        return new TextDecoder().decode(Uint8Array.from(atob(body.trim()), ch => ch.charCodeAt(0)))
      }
      return body
    }
  }
  throw new Error('Поддерживается экспорт Confluence в Word (.doc) или HTML.')
}

// Detached template contents are inert. Only text leaves this parser.
export function salesKitSections(raw: string) {
  const template = document.createElement('template')
  template.innerHTML = salesKitHtml(raw)
  template.content.querySelectorAll('script,style,svg,noscript,nav,iframe,object').forEach(el => el.remove())
  const sections: { title: string; text: string }[] = []
  let heading = 'Начало документа'
  let lines: string[] = []
  const clean = (el: Element) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  function flush() {
    if (lines.length) sections.push({ title: heading, text: lines.join('\n') })
    lines = []
  }
  for (const el of Array.from(template.content.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,tr'))) {
    if (el.parentElement?.closest('p,li,tr')) continue
    const text = clean(el)
    if (!text) continue
    if (/^H\d$/.test(el.tagName)) {
      flush()
      heading = text.slice(0, 300)
    } else if (el.tagName === 'TR') {
      const row = el as HTMLTableRowElement
      const table = row.closest('table')
      const headers = table?.rows[0]
      lines.push(Array.from(row.cells, (cell, i) => {
        const label = headers && headers !== row && headers.cells[i] ? clean(headers.cells[i]) : ''
        return label ? label + ': ' + clean(cell) : clean(cell)
      }).join(' | '))
    } else lines.push(text)
  }
  flush()
  return sections
}
