export default defineNuxtConfig({
  // D48: layers are registered explicitly (layers/modules/* and layers/verticals/* are grouping folders).
  extends: ['./layers/core', './layers/modules/agent', './layers/modules/kits', './layers/verticals/papeleria'],
  ssr: false,
  // Agent worktrees (with their own node_modules) and SQL/backups are not app code: don't watch them (EMFILE).
  ignore: ['.claude/**', 'supabase/**', 'integrations/**/.venv/**'],
  vite: {
    server: {
      watch: { ignored: ['**/.claude/**', '**/supabase/**', '**/.venv/**'] },
      allowedHosts: ['localhost', '.ngrok-free.app']
    }
  },
  experimental: {
    appManifest: false
  },
  nitro: {
    // Nitro scans each server/ directory (root and layers) for its own `modules/`. server/modules holds the
    // application's hexagonal modules, not Nitro modules. The pattern is relative to each scanned server/ dir:
    // 'server/modules/**' would not match (verified: 100 files still scanned), and '**/modules/**' would also hide
    // nested folders named modules inside routes or layers.
    ignore: ['modules/**']
  },
  // Pinia stores live in layers/*/app/stores (the module scans every layer's app dir).
  modules: ['@nuxt/ui', '@vueuse/nuxt', '@pinia/nuxt'],
  // F9-T14: icons are bundled into the client (scan of the literal names in .vue files plus Nuxt UI's own icons),
  // never fetched from the Iconify API, so the POS keeps its icons without internet.
  icon: {
    provider: 'none',
    fallbackToApi: false,
    clientBundle: { scan: true }
  },
  css: ['~/assets/css/main.css'],
  runtimeConfig: {
    posAgentToken: process.env.POS_AGENT_TOKEN || '',
    // Encrypts the per-seller Supabase sessions opened from /vincular (min. 32 chars).
    posAgentSessionKey: process.env.POS_AGENT_SESSION_KEY || '',
    // Optional public origin for the /vincular link; defaults to the request origin.
    posAgentPublicUrl: process.env.POS_AGENT_PUBLIC_URL || '',
    posAgentReviewTtlHours: Number(process.env.POS_AGENT_REVIEW_TTL_HOURS || 48),
    posAgentModel: process.env.POS_AGENT_MODEL || 'gpt-4o-mini',
    // Model of the step-2 sales selector (POS_AGENT_SELECTOR=llm); gpt-5.4 won the benchmark (0 wrong «alta»).
    posAgentSelectorModel: process.env.POS_AGENT_SELECTOR_MODEL || 'gpt-5.4',
    posAgentEmbeddingModel: process.env.POS_AGENT_EMBEDDING_MODEL || 'text-embedding-3-small',
    // Validation-only mode for tests with real reads: never calls create_sale. Off by default.
    posAgentDryRun: ['1', 'true'].includes(String(process.env.POS_AGENT_DRY_RUN || '').trim().toLowerCase()),
    // Background vector indexing during searches WRITES to the database. Off unless explicitly enabled.
    // Step-2 agent: llm (selector → consolidated sale → simplified registrar) or legacy (current). Default legacy.
    posAgentSelector: process.env.POS_AGENT_SELECTOR || 'legacy',
    posAgentSearchAutoindex: ['1', 'true'].includes(String(process.env.POS_AGENT_SEARCH_AUTOINDEX || '').trim().toLowerCase()),
    posAgentStorageDir: process.env.POS_AGENT_STORAGE_DIR || '.data/agent',
    supabaseServiceRole: process.env.SUPABASE_SERVICE_ROLE || '',
    openaiApiKey: process.env.OPENAI_API_KEY || '',
    // Server-only Supabase credentials (do not expose to the client)
    supabaseUrl: process.env.SUPABASE_URL || process.env.NUXT_PUBLIC_SUPABASE_URL || '',
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY || process.env.NUXT_PUBLIC_SUPABASE_ANON_KEY || '',
    public: {
      appName: process.env.NUXT_PUBLIC_APP_NAME || 'THRANDUIL'
    }
  },
  app: {
    head: {
      title: 'THRANDUIL',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' }
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/branding/thranduil-mark.svg' }
      ]
    }
  }
})
