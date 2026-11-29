import { createCacheStore } from './indexed-db'
import type { CachedItem, LocalPosCart, LocalPosCartsCache, PosCartLine } from './types'
import type { ErpNextClient } from './erpnext'
import { listAllDocuments } from './pagination'

/** Where saved POS carts live, keyed by `localCartsScope`. */
export const posCartsLocation = { databaseName: 'mauricio-erpnext-pos-local', storeName: 'carts' }
const store = createCacheStore<LocalPosCartsCache>(posCartsLocation)

import { baseProfileId } from './cache-scope'

export function localCartsScope(profileId: string, posProfileName: string) {
  return `${baseProfileId(profileId)}::${posProfileName}`
}

export function emptyLocalCarts(profileId: string, posProfileName: string): LocalPosCartsCache {
  return { profileId: localCartsScope(profileId, posProfileName), schemaVersion: 1, activeCartId: null, current: { lines: [], customer: '' }, carts: [] }
}

function validLines(value: unknown): PosCartLine[] {
  if (!Array.isArray(value)) return []
  return value.filter((line): line is PosCartLine => Boolean(line && typeof line === 'object' && typeof (line as PosCartLine).itemCode === 'string' && typeof (line as PosCartLine).itemName === 'string' && Number.isFinite(Number((line as PosCartLine).qty)) && Number.isFinite(Number((line as PosCartLine).rate)))).map((line) => ({ ...line, qty: Number(line.qty), rate: Number(line.rate) }))
}

function normalizeCart(cart: LocalPosCart): LocalPosCart | null {
  if (!cart || typeof cart.id !== 'string' || typeof cart.name !== 'string') return null
  return { ...cart, lines: validLines(cart.lines), customer: typeof cart.customer === 'string' ? cart.customer : '', createdAt: typeof cart.createdAt === 'string' ? cart.createdAt : new Date().toISOString(), updatedAt: typeof cart.updatedAt === 'string' ? cart.updatedAt : new Date().toISOString() }
}

export async function readLocalPosCarts(profileId: string, posProfileName: string) {
  const scope = localCartsScope(profileId, posProfileName)
  const saved = await store.read(scope)
  if (!saved) return emptyLocalCarts(profileId, posProfileName)
  return { ...emptyLocalCarts(profileId, posProfileName), ...saved, profileId: scope, schemaVersion: 1 as const, current: { lines: validLines(saved.current?.lines), customer: typeof saved.current?.customer === 'string' ? saved.current.customer : '' }, carts: (saved.carts ?? []).map(normalizeCart).filter((cart): cart is LocalPosCart => Boolean(cart)), activeCartId: typeof saved.activeCartId === 'string' ? saved.activeCartId : null }
}

export function writeLocalPosCarts(cache: LocalPosCartsCache) { return store.write(cache) }

/** A saved cart can reference any accessible customer, including beyond the first page. */
export function loadPosCustomers(client: ErpNextClient) {
  return listAllDocuments<{ name: string; customer_name?: string }>(client, 'Customer', {
    fields: ['name', 'customer_name'], filters: [['disabled', '=', 0]], orderBy: 'name asc',
  })
}

/** Verify the references before showing saved work; never mutate the stored draft on failure. */
export function verifyLocalPosCarts(cache: LocalPosCartsCache, items: readonly CachedItem[], customers: readonly { name: string }[]): LocalPosCartsCache {
  const carts = [cache.current, ...cache.carts]
  const itemNames = [...new Set(carts.flatMap((cart) => cart.lines.map((line) => line.itemCode)).filter(Boolean))]
  const allowedItems = new Map(items.map((item) => [item.name, item.item_name || item.name]))
  const allowedCustomers = new Set(customers.map((customer) => customer.name))
  if (itemNames.some((name) => !allowedItems.has(name)) || carts.some((cart) => cart.customer && !allowedCustomers.has(cart.customer))) throw new Error('Local cart references could not be verified')
  const sanitize = <T extends { lines: PosCartLine[] }>(cart: T): T => ({ ...cart, lines: cart.lines.map((line) => ({ ...line, itemName: allowedItems.get(line.itemCode) ?? line.itemCode })) })
  return { ...cache, current: sanitize(cache.current), carts: cache.carts.map(sanitize) }
}
