import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ErpNextDocumentLink } from './erpnext-document-link'
import type { ErpNextClient } from '../lib/erpnext'
import { Button, Field, IconButton, Input, Notice, SearchInput, Spinner } from './ui'
import { formatMoney, lineTotal, cartTotals } from '../lib/pos'
import { fuzzyMatch } from '../lib/search'
import { quickCashAmounts } from '../lib/shortcuts'
import type { PosCartLine, PosPaymentLine, PosPaymentMethod, PosSaleSummary, PosTaxRow } from '../lib/types'
import { useListPage } from './use-list-page'

function money(value: number, currency = 'MXN') { return formatMoney(value, currency) }
function formatFactor(value: number) { return Number.isInteger(value) ? String(value) : value.toLocaleString('es-MX', { maximumFractionDigits: 6 }) }
function formatWeight(value: string | number, unit: string) {
  const number = Number(String(value).replace(',', '.'))
  return Number.isFinite(number) ? `${number.toLocaleString('es-MX', { maximumFractionDigits: 2 })} ${unit}`.trim() : `${value} ${unit}`.trim()
}
function cartWeight(line: PosCartLine) {
  if (Number(line.weightPerUnit ?? 0) > 0) return formatWeight(line.weightPerUnit ?? 0, line.weightUom || '')
  const match = line.itemName.match(/(?:^|\s)(\d+(?:[.,]\d+)?)\s*(kg|g|mg|lb|oz|ml|l)\s*$/i)
  return match ? formatWeight(match[1], match[2]) : ''
}
function cartItemName(line: PosCartLine) {
  const weight = cartWeight(line)
  if (!weight) return line.itemName
  const escapedWeight = weight.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return line.itemName.replace(new RegExp(`\\s*(?:[-–—|/]\\s*)?${escapedWeight}\\s*$`, 'i'), '').trim() || line.itemName
}

export function PosPayments({ methods, payments, total, currency, cashMethods = [], notice, onChange }: { methods: PosPaymentMethod[]; payments: PosPaymentLine[]; total: number; currency: string; cashMethods?: string[]; notice?: string; onChange: (payments: PosPaymentLine[]) => void }) {
  const { t } = useTranslation()
  const paid = payments.reduce((sum, payment) => sum + payment.amount, 0)
  const active = payments.filter((payment) => payment.amount > 0)
  const canChange = active.length === 1 && cashMethods.includes(active[0].modeOfPayment)
  const change = canChange ? Math.max(0, paid - total) : 0
  const missing = Math.max(0, total - paid)
  const overpaidMixed = paid > total && !canChange
  const defaultMethod = methods.find((method) => method.default) ?? methods[0]
  const cashMethod = methods.find((method) => cashMethods.includes(method.mode_of_payment))
  const amountOf = (mode: string) => payments.find((payment) => payment.modeOfPayment === mode)?.amount ?? 0
  const setAmount = (mode: string, amount: number) => onChange(methods.map((method) => ({ modeOfPayment: method.mode_of_payment, amount: method.mode_of_payment === mode ? amount : amountOf(method.mode_of_payment) })))
  // Quick cash replaces any split: the whole sale is paid in cash with the tapped amount.
  const payCash = (amount: number) => cashMethod && onChange([{ modeOfPayment: cashMethod.mode_of_payment, amount }])
  return <section className="pos-payment card">
    <div className="pos-section-heading"><div><h2>{t('pos.sales.payment')}</h2>{notice ? <span className="pos-payment-notice" role="status">{notice}</span> : <span>{t('pos.sales.mixedPayment')}</span>}</div></div>
    {cashMethod && total > 0 && <div className="pos-quick-cash" role="group" aria-label={t('pos.payment.quickCash', { method: cashMethod.mode_of_payment })}>
      <Button type="button" size="compact" variant="secondary" onClick={() => payCash(Math.round(total * 100) / 100)}>{t('pos.payment.exact')}</Button>
      {quickCashAmounts(total).map((amount) => <Button key={amount} type="button" size="compact" variant="secondary" onClick={() => payCash(amount)}>{money(amount, currency)}</Button>)}
    </div>}
    <div className="pos-payment-lines">{methods.map((method) => <Field key={method.mode_of_payment} label={method.mode_of_payment}><Input type="number" min="0" step="0.01" inputMode="decimal" data-pos-payment={method.mode_of_payment} data-pos-payment-default={method === defaultMethod || undefined} value={amountOf(method.mode_of_payment) || ''} placeholder="0" onFocus={(event) => event.target.select()} onChange={(event) => setAmount(method.mode_of_payment, Number(event.target.value))} /></Field>)}</div>
    <div className="pos-payment-summary"><span>{t('pos.sales.received')} <b>{money(paid, currency)}</b></span>{missing > 0.004 ? <span className="pos-payment-due">{t('pos.payment.due')} <b>{money(missing, currency)}</b></span> : <span className="pos-payment-change" aria-live="polite">{t('pos.sales.change')} <b>{money(change, currency)}</b></span>}</div>
    {overpaidMixed && <p className="notice notice-warning" role="alert">{t('posExtra.cashOnlyChange')}</p>}
  </section>
}

export function PosSaleHistory({ client, doctype, sales, loading, error, currency, onRefresh, onReturn, onPrint }: { client: ErpNextClient; doctype: string; sales: PosSaleSummary[]; loading: boolean; error?: string; currency: string; onRefresh: () => void; onReturn?: (name: string) => void; onPrint?: (name: string) => void }) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const filtered = useMemo(() => sales.filter((sale) => !search.trim() || fuzzyMatch(search, [sale.name, sale.customer])), [sales, search])
  const salePage = useListPage(filtered, search)
  return <section className="pos-history card"><div className="pos-section-heading"><div><h2>{t('pos.sales.shiftSales')}</h2><span>{t('pos.sales.confirmedInvoices', { count: sales.length })}</span></div><Button variant="secondary" size="compact" onClick={onRefresh}>{t('common.refresh')}</Button></div><SearchInput value={search} onChange={(event) => setSearch(event.target.value)} onClear={() => setSearch('')} placeholder={t('posExtra.returnSearch')} aria-label={t('posExtra.returnSearch')} />{error && <Notice>{error}</Notice>}{loading ? <Spinner /> : <div ref={salePage.topRef} className="pos-history-list">{salePage.rows.map((invoice) => <div key={invoice.name}><strong>{invoice.name}</strong><span>{invoice.customer || t('pos.sales.genericCustomer')}</span><b>{money(Number(invoice.grand_total ?? 0), currency)}</b><div className="pos-history-actions"><ErpNextDocumentLink client={client} doctype={invoice.doctype || doctype} name={invoice.name} />{onPrint && <Button variant="secondary" size="compact" onClick={() => onPrint(invoice.name)}>{t('posExtra.receipt')}</Button>}{onReturn && <Button variant="secondary" size="compact" onClick={() => onReturn(invoice.name)}>{t('pos.sales.return')}</Button>}</div></div>)}{!filtered.length && <p className="muted">{sales.length ? t('common.noResults') : t('pos.sales.noConfirmedSales')}</p>}</div>}{!loading && salePage.pagination}</section>
}

export function PosCart({ lines, taxRows, currency, canEditRate, canDiscount, compactTotals = false, onChange, onRemove, onEditPrice }: { lines: PosCartLine[]; taxRows: PosTaxRow[]; currency: string; canEditRate: boolean; canDiscount: boolean; compactTotals?: boolean; onChange: (index: number, patch: Partial<PosCartLine>) => void; onRemove: (index: number) => void; onEditPrice: (index: number) => void }) {
  const { t } = useTranslation()
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle')
  const totals = cartTotals(lines, taxRows)
  const visibleTaxes = totals.taxes.filter((tax) => tax.amount !== 0)
  const copyCart = async () => {
    const text = lines.map((line) => {
      const uom = line.uom || line.stockUom || 'UOM'
      const weight = cartWeight(line) || '—'
      const presentation = weight === '—' ? uom : `${uom} · ${weight}`
      return `${line.qty}x ${cartItemName(line)}, ${presentation}, ${money(line.rate, currency)}`
    }).join('\n')
    try { await navigator.clipboard.writeText(text); setCopyStatus('copied'); window.setTimeout(() => setCopyStatus('idle'), 1800) } catch { setCopyStatus('error'); window.setTimeout(() => setCopyStatus('idle'), 2500) }
  }
  return <section className="pos-cart card"><div className="pos-section-heading"><div><h2>{t('pos.sales.currentSale')}</h2><span>{t('pos.sales.linesTotal', { count: lines.length, total: money(totals.total, currency) })}</span></div><div className="pos-cart-heading-actions"><IconButton type="button" className="pos-cart-copy" label="Copiar carrito" title={copyStatus === 'error' ? t('connection.clipboardError') : copyStatus === 'copied' ? t('connection.shareCopied') : 'Copiar carrito'} onClick={copyCart} disabled={!lines.length} icon={copyStatus === 'copied' ? '✓' : '⧉'} /><span className="pos-hint">{t('pos.sales.activeShift')}</span></div></div>{!lines.length ? <div className="pos-empty">{t('pos.sales.addProducts')}</div> : <div className="pos-cart-lines">{lines.map((line, index) => { const uom = line.uom || line.stockUom || 'UOM'; const stockUom = line.stockUom || uom; const factor = line.conversionFactor || 1; const weight = cartWeight(line); const displayName = cartItemName(line); return <div className="pos-cart-line" key={line.itemCode + '-' + line.uom}><div className="pos-cart-line-info"><strong>{displayName}</strong><div className="pos-cart-uom"><span className="pos-cart-uom-badge">{t('pos.sales.uomLabel')} {uom}</span>{weight && <span className="pos-cart-weight-badge">{t('catalog.table.weight')}: {weight}</span>}{factor !== 1 && <span className="pos-cart-uom-conversion">1 {uom} = {formatFactor(factor)} {stockUom}</span>}</div><small>{line.itemCode} · {money(line.rate, currency)} {t('pos.sales.each')}{line.rateOverride ? ` · ${t('pos.sales.listPrice')} ${money(line.priceListRate ?? line.rate, currency)}` : ''}</small>{line.rateOverride && <span className="pos-custom-rate-badge">{t('pos.sales.customPrice')}</span>}</div>{(canEditRate || canDiscount) && <div className="pos-cart-line-extra">{canEditRate && <button type="button" className="pos-edit-price" onClick={() => onEditPrice(index)} aria-label={t('pos.sales.editPriceFor', { name: displayName })}>{t('pos.sales.editPrice')}</button>}{canDiscount && <label className="pos-line-discount"><span>{t('posExtra.lineDiscount')}</span><Input aria-label={t('posExtra.lineDiscountFor', { name: displayName })} type="number" min="0" max="100" step="0.01" value={line.discountPercentage ?? 0} onChange={(event) => onChange(index, { discountPercentage: Number(event.target.value) })} /></label>}</div>}<Input className="pos-cart-qty" aria-label={t('pos.sales.quantityFor', { name: displayName, uom })} type="number" min="0.001" step="any" value={line.qty} onChange={(event) => onChange(index, { qty: Number(event.target.value) })} /><strong className="pos-cart-line-total">{money(lineTotal(line), currency)}</strong><button type="button" className="pos-remove" onClick={() => onRemove(index)} aria-label={t('pos.sales.remove', { name: displayName })} title={t('pos.sales.remove', { name: displayName })}>×</button></div> })}</div>}<div className="pos-totals" data-compact={compactTotals || undefined}>{!compactTotals && <><span>{t('pos.sales.subtotalWithoutTaxes')} <b>{money(totals.subtotalWithoutTaxes, currency)}</b></span>{totals.discount > 0 && <span>{t('pos.sales.discount')} <b>-{money(totals.discount, currency)}</b></span>}{taxRows.length > 0 ? <div className="pos-tax-breakdown" aria-label={t('pos.sales.taxBreakdown')}>{visibleTaxes.length > 1 && <span className="pos-tax-title">{t('pos.sales.taxes')}</span>}{visibleTaxes.map((tax, index) => <span key={(tax.account_head || tax.description || 'tax') + '-' + index}><span>{tax.description || tax.account_head || `${t('pos.sales.tax')} ${index + 1}`}{tax.rate ? ` (${tax.rate}%)` : ''}</span><b>{money(tax.amount, currency)}</b></span>)}{visibleTaxes.length > 1 && <span className="pos-tax-total"><span>{t('pos.sales.totalTaxes')}</span><b>{money(totals.totalTaxes, currency)}</b></span>}</div> : <span className="pos-tax-empty">{t('pos.sales.noTaxes')}</span>}</>}<span className="pos-total">{t('pos.sales.totalWithTaxes')} <b>{money(totals.total, currency)}</b></span>{!compactTotals && <small className="pos-total-note">{t('posExtra.serverTotalNotice')}</small>}</div></section>
}
