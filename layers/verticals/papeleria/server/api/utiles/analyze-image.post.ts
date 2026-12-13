import { readMultipartFormData } from 'h3'

import { ValidationError } from '../../../../../core/server/shared/domain/errors'
import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { getAiProvider } from '../../../../../core/server/shared/infrastructure/openaiProvider'
import { readListPhoto } from '../../application/schoolListReading'

// F8-T11: the lines of a school list photo (multipart field `image`). Permission before reading the body or calling
// the AI.
export default defineApiHandler({ permission: 'products.view' }, async ({ event }) => {
  const part = (await readMultipartFormData(event))?.find((p) => p.name === 'image')
  if (!part?.data.length) throw new ValidationError('No se recibió la imagen')
  return readListPhoto(getAiProvider(), { data: part.data, mimeType: part.type || 'image/jpeg' })
})
