import { z } from 'zod'

export const moduleIdSchema = z.string().regex(/^[a-z][a-z0-9-]{1,39}$/)
export const setModuleSchema = z.object({ enabled: z.boolean() })
