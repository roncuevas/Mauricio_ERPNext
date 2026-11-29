import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { VariantRoots } from './variant-tree'

vi.mock('react-i18next', () => ({ initReactI18next: { type: '3rdParty', init: () => {} }, useTranslation: () => ({ t: (key: string) => key }) }))

describe('variant actions', () => {
  it('only offers creation with permission, including on expanded children', () => {
    const parent = { name: 'parent', has_variants: 1 }
    const child = { name: 'child', has_variants: 1, variant_of: 'parent' }
    const props = { items: [parent], childrenByParent: new Map([['parent', [child]]]), uomOnly: false, search: '', expanded: new Set(['parent']), onToggle: () => undefined }
    const render = (canCreate: boolean) => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(VariantRoots, { ...props, canCreate })))
    expect(render(false)).not.toContain('/variants/new?')
    expect(render(false)).toContain('/variants/child')
    expect(render(true).match(/\/variants\/new\?/g)).toHaveLength(2)
  })
})
