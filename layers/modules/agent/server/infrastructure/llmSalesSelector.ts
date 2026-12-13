import { makeSelectorBuildDraft, type CatalogAnswerer, type SelectorCatalog } from '../application/salesSelector'
import { makeOpenAIReviewerModel, makeOpenAISelectorModel } from './openaiSalesSelector'
import { makeSalesReviewer } from '../application/salesReviewer'
import { makeSupabaseSelectorCatalog } from './supabaseSelectorCatalog'

/** One selector catalog per process, mode and business (its memory cache is shared by every request). */
const catalogs = new Map<string, () => Promise<SelectorCatalog>>()

/**
 * Step 2: the sales selector agent wired for process 2's
 * `buildDraft(messages, previous)`. READ-ONLY catalog (stock minus the business's live reservations, the same
 * the registrar uses); model = POS_AGENT_SELECTOR_MODEL.
 */
export const makeLlmSalesSelector = (options: { apiKey: string; model: string; reserved: () => Promise<Map<string, number>>; storeKey: string; answer?: CatalogAnswerer }) => {
  let catalog = catalogs.get(options.storeKey)
  if (!catalog) {
    catalog = makeSupabaseSelectorCatalog({ reserved: options.reserved })
    catalogs.set(options.storeKey, catalog)
  }
  return makeSelectorBuildDraft({
    model: makeOpenAISelectorModel(options.apiKey, options.model || 'gpt-5.4'),
    // Second AI pass (owner: «no omitir nada; si es incoherencia, preguntar»).
    reviewer: makeSalesReviewer(makeOpenAIReviewerModel(options.apiKey, options.model || 'gpt-5.4')),
    catalog,
    answer: options.answer
  })
}
