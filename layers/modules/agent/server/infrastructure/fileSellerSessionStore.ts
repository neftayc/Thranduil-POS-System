import { mkdir, open, readFile, readdir, rename } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { IdentificationRecord, SellerSessionRecord, SellerSessionStore } from '../application/sellerSessions'

// Local single-host storage (same model as the agent store). Records contain only hashes
// and AES-GCM sealed tokens; files are created with mode 0600 in a 0700 directory.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CODE = /^[A-Z0-9]{7}$/

/** In-process turns per key: enough here, because the files belong to a single process. */
const makeTurns = () => {
  const tails = new Map<string, Promise<unknown>>()
  return async <T>(key: string, work: () => Promise<T>, ifBusy?: () => T): Promise<T> => {
    if (ifBusy && tails.has(key)) return ifBusy()
    const turn = (tails.get(key) ?? Promise.resolve()).then(work)
    const tail = turn.catch(() => undefined)
    tails.set(key, tail)
    try { return await turn }
    finally { if (tails.get(key) === tail) tails.delete(key) }
  }
}

export const makeFileSellerSessionStore = (directory: string): SellerSessionStore => {
  const failures = new Map<string, { count: number; since: number }>()
  const currentFailures = (key: string, windowMs: number) => {
    const entry = failures.get(key)
    return entry && Date.now() - entry.since <= windowMs ? entry : null
  }
  const root = resolve(directory)
  const init = () => mkdir(root, { recursive: true, mode: 0o700 })
  const file = (kind: string, id: string, pattern = UUID) => {
    if (!pattern.test(id)) throw new Error('Identificador inválido')
    return join(root, `${kind}-${id}.json`)
  }
  const read = async <T>(path: string): Promise<T | null> => {
    try { return JSON.parse(await readFile(path, 'utf8')) as T }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error }
  }
  const write = async (path: string, value: unknown) => {
    await init()
    const temporary = `${path}.${randomUUID()}.tmp`
    const handle = await open(temporary, 'wx', 0o600)
    try {
      await handle.writeFile(JSON.stringify(value))
      await handle.sync()
    } finally {
      await handle.close()
    }
    await rename(temporary, path)
  }
  const codeKey = (code: string) => code.replace('-', '')
  return {
    getIdentification: id => read<IdentificationRecord>(file('identification', id)),
    async findIdentificationByCode(code) {
      if (!CODE.test(code)) return null
      const index = await read<{ id: string }>(file('code', code, CODE))
      return index ? read<IdentificationRecord>(file('identification', index.id)) : null
    },
    async saveIdentification(value) {
      await write(file('identification', value.id), value)
      await write(file('code', codeKey(value.user_code), CODE), { id: value.id })
    },
    getSession: id => read<SellerSessionRecord>(file('session', id)),
    saveSession: value => write(file('session', value.id), value),
    async listSessions() {
      await init()
      const names = (await readdir(root)).filter(name => /^session-[0-9a-f-]{36}\.json$/i.test(name))
      const sessions = await Promise.all(names.map(name => read<SellerSessionRecord>(join(root, name))))
      return sessions.filter((s): s is SellerSessionRecord => Boolean(s))
    },
    exclusive: makeTurns(),
    countFailures: async (key, windowMs) => currentFailures(key, windowMs)?.count ?? 0,
    async addFailure(key, windowMs) {
      const entry = currentFailures(key, windowMs)
      if (entry) entry.count++
      else failures.set(key, { count: 1, since: Date.now() })
    }
  }
}
