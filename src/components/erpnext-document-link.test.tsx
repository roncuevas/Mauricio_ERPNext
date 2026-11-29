import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { createErpNextClient } from '../lib/erpnext'
import { ErpNextDocumentLink } from './erpnext-document-link'

vi.mock('react-i18next', () => ({ initReactI18next: { type: '3rdParty', init: () => {} }, useTranslation: () => ({ t: () => 'Abrir en ERPNext' }) }))

const client = createErpNextClient({ id: 'profile', label: 'test', baseUrl: 'https://erp.example.com', apiKey: 'private-key', apiSecret: 'private-secret' })

describe('ERPNext document link', () => {
  it('opens the encoded document in another tab without credentials', () => {
    const html = renderToStaticMarkup(createElement(ErpNextDocumentLink, { client, doctype: 'Item Price', name: 'A/B ñ' }))
    expect(html).toContain('href="https://erp.example.com/app/item-price/A%2FB%20%C3%B1"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
    expect(html).toContain('aria-label="Abrir en ERPNext: A/B ñ"')
    expect(html).not.toContain('private-secret')
  })

  it('uses the single DocType route and hides unsaved documents', () => {
    expect(renderToStaticMarkup(createElement(ErpNextDocumentLink, { client, doctype: 'System Settings', name: 'System Settings', single: true }))).toContain('href="https://erp.example.com/app/system-settings"')
    expect(renderToStaticMarkup(createElement(ErpNextDocumentLink, { client, doctype: 'Item' }))).toBe('')
  })
})
