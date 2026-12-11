import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { getSupabaseAdminClient } from '../../../../../core/server/utils/supabase'
import { unwrap } from '../../infrastructure/schoolDb'

// The business's institutions. Any member reads (school_lists.view); the admin client is filtered by the business.
export default defineApiHandler({ permission: 'school_lists.view' }, async ({ tenantId }) =>
  unwrap(await getSupabaseAdminClient().from('pap_institutions').select('id, name, short_name, active')
    .eq('tenant_id', tenantId).order('name')))
