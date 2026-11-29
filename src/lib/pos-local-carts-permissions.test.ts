import { describe, expect, it, vi } from 'vitest'
import { emptyLocalCarts, loadPosCustomers, verifyLocalPosCarts } from './pos-local-carts'
import type { ErpNextClient } from './erpnext'

describe('saved cart authorization', () => {
  it('can restore a cart whose authorized customer is on a later page', async () => {
    const firstPage = Array.from({ length: 500 }, (_, index) => ({ name: `C-${index}` }))
    const listDocuments = vi.fn().mockResolvedValueOnce({ data: firstPage }).mockResolvedValueOnce({ data: [{ name: 'C-later' }] })
    const customers = await loadPosCustomers({ listDocuments } as unknown as ErpNextClient)
    const cache = { ...emptyLocalCarts('profile', 'Caja'), current: { customer: 'C-later', lines: [] } }
    expect(verifyLocalPosCarts(cache, [], customers).current.customer).toBe('C-later')
    expect(listDocuments).toHaveBeenLastCalledWith('Customer', expect.objectContaining({ start: 500 }))
  })

  it('does not accept a partial customer list when a later page fails', async () => {
    const listDocuments = vi.fn().mockResolvedValueOnce({ data: Array.from({ length: 500 }, (_, index) => ({ name: `C-${index}` })) }).mockRejectedValueOnce(new Error('unavailable'))
    await expect(loadPosCustomers({ listDocuments } as unknown as ErpNextClient)).rejects.toThrow('unavailable')
  })
  it('uses the current item label after checking every saved reference', async () => {
    const cache = { ...emptyLocalCarts('profile', 'Caja'), current: { customer: 'C-1', lines: [{ itemCode: 'I-1', itemName: 'Old name', qty: 1, rate: 5 }] } }
    const checked = verifyLocalPosCarts(cache, [{ name: 'I-1', item_name: 'Current name' }], [{ name: 'C-1' }])
    expect(checked.current.lines[0].itemName).toBe('Current name')
    expect(cache.current.lines[0].itemName).toBe('Old name')
  })

  it('rejects inaccessible saved references without altering the stored work', async () => {
    const cache = { ...emptyLocalCarts('profile', 'Caja'), current: { customer: 'C-1', lines: [] } }
    expect(() => verifyLocalPosCarts(cache, [], [])).toThrow()
    expect(cache.current.customer).toBe('C-1')
  })

  it('also checks inactive carts before they can be listed or restored', () => {
    const cache = { ...emptyLocalCarts('profile', 'Caja'), carts: [{ id: 'cart', name: 'Saved', createdAt: 'now', updatedAt: 'now', customer: '', lines: [{ itemCode: 'PRIVATE', itemName: 'Old label', qty: 1, rate: 5 }] }] }
    expect(() => verifyLocalPosCarts(cache, [], [])).toThrow()
    expect(cache.carts[0].lines[0].itemName).toBe('Old label')
  })
})
