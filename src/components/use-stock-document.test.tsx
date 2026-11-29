import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { useStockDraft } from './use-stock-document'

type Draft = { warehouse: string; lines: { itemCode: string }[] }
const initial = (): Draft => ({ warehouse: '', lines: [] })
const key = 'test-stock-draft'

beforeAll(() => { (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true })
afterEach(() => { sessionStorage.clear(); document.body.innerHTML = '' })

function DraftView({ allowed }: { allowed: boolean }) {
  const draft = useStockDraft(key, initial, () => true, { ready: true, canRestore: () => allowed })
  return <output>{draft.blocked ? 'blocked' : draft.pending ? 'pending' : draft.draft.lines[0]?.itemCode ?? 'empty'}</output>
}

describe('stock draft permission checks', () => {
  it('does not display or overwrite unverified work', async () => {
    const saved: Draft = { warehouse: 'W', lines: [{ itemCode: 'PRIVATE' }] }
    sessionStorage.setItem(key, JSON.stringify(saved))
    const target = document.createElement('div')
    document.body.append(target)
    const root = createRoot(target)
    await act(async () => { root.render(<DraftView allowed={false} />) })
    expect(target.textContent).toBe('blocked')
    expect(JSON.parse(sessionStorage.getItem(key)!)).toEqual(saved)
    await act(async () => { root.unmount() })
  })
})
