// Inspect the authored href. An anchor's absolute .href turns a relative
// filename into a URL on the app's localhost origin.
export function isRepositoryHref(href: string) {
  if (!href || /^[?#]/.test(href) || /^[\\/]{2}/.test(href)) return false
  if (/^file:/i.test(href)) return /^file:\/\/(?:localhost)?\/(?![\\/])/i.test(href)
  if (/^[a-z]:(?:[\\/]|%5c)/i.test(href)) return true
  return !/^[a-z][a-z\d+.-]*:/i.test(href) || /^[^/:]+\.[\w-]+:\d+(?::\d+)?$/.test(href)
}
