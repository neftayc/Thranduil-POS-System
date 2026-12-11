import { z } from 'zod'

export const moduleIdSchema = z.string().regex(/^[a-z][a-z0-9-]{1,39}$/)
export const setModuleSchema = z.object({ enabled: z.boolean() })

/** Combo planner drafts (kits module): the screen's own JSON, kept as is. */
export const kitPlansSchema = z.object({ combos: z.array(z.unknown()).max(200) })
