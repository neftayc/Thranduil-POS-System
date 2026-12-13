import { z } from 'zod'

import { makeHybridProductSearch } from '../../../../../core/server/contexts/catalog'
import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { getAiProvider } from '../../../../../core/server/shared/infrastructure/openaiProvider'
import { matchListItems } from '../../application/schoolListReading'

// F8-T11: catalog products (live price and stock) for the lines of a school list.
export default defineApiHandler({ permission: 'products.view', body: z.object({ items: z.array(z.unknown()) }) }, async ({ body, uow }) => {
  const ai = getAiProvider()
  return matchListItems(ai, makeHybridProductSearch(uow.run, ai.embed), body.items)
})
