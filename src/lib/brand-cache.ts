import type { BrandCatalogCache } from './types'
import type { DocTypeField } from './types'
import { createCacheStore } from './indexed-db'

export const brandCacheLocation = { databaseName: 'mauricio-erpnext-brands', storeName: 'brand-catalogs' }
const store = createCacheStore<BrandCatalogCache>(brandCacheLocation)

export const readBrandCatalog = store.read
export const writeBrandCatalog = store.write

export function brandListFields(fields: DocTypeField[]) {
  return fields.some((field) => field.fieldname === 'disabled') ? ['name', 'disabled'] : ['name']
}
