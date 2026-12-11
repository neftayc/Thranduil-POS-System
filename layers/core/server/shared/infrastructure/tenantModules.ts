import { sql } from 'drizzle-orm'

import { ConflictError, NotFoundError, ValidationError } from '../domain/errors'
import type { ModuleRegistry } from '../modules/registry'
import type { Tx } from './unitOfWork'

// Activation of modules per business (F8-T1). Turning a module off keeps its data: it only stops being visible.

/** Modules on for the transaction's business; `core` modules are always on. */
export const activeModuleIds = async (tx: Tx, registry: ModuleRegistry): Promise<Set<string>> => {
  const rows = await tx.execute<{ module_id: string }>(sql`
    select module_id from public.tenant_modules where tenant_id = public.current_tenant() and enabled`)
  return new Set([...registry.all().filter(m => m.kind === 'core').map(m => m.id), ...rows.map(r => r.module_id)])
}

export const setModuleEnabled = async (tx: Tx, registry: ModuleRegistry, moduleId: string, enabled: boolean) => {
  const manifest = registry.get(moduleId)
  if (!manifest) throw new NotFoundError('Módulo no encontrado')
  if (manifest.kind === 'core') throw new ValidationError('Los módulos del núcleo no se desactivan')
  const active = await activeModuleIds(tx, registry)
  if (enabled) {
    const missing = (manifest.dependsOn ?? []).filter(d => !active.has(d))
    if (missing.length) throw new ConflictError(`Primero activa: ${missing.join(', ')}`)
  } else {
    const dependents = registry.all().filter(m => active.has(m.id) && m.dependsOn?.includes(moduleId)).map(m => m.id)
    if (dependents.length) throw new ConflictError(`Primero desactiva: ${dependents.join(', ')}`)
  }
  await tx.execute(sql`
    insert into public.tenant_modules (tenant_id, module_id, enabled, enabled_at)
    values (public.current_tenant(), ${moduleId}, ${enabled}, now())
    on conflict (tenant_id, module_id) do update set enabled = excluded.enabled,
      enabled_at = case when excluded.enabled then now() else tenant_modules.enabled_at end`)
}
