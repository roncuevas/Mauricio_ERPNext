const catalogTabPaths = ['/items', '/variants', '/prices', '/pendientes']

export function catalogTabHref(pathname: string, query: string, to: string) {
  if (!catalogTabPaths.includes(pathname) || !catalogTabPaths.includes(to)) return to

  const params = new URLSearchParams(query)
  const search = pathname === '/pendientes' ? params.get('q') : params.get('search')
  if (!search) return to

  const targetParam = to === '/pendientes' ? 'q' : 'search'
  return `${to}?${targetParam}=${encodeURIComponent(search)}`
}
