// D25. Blocking (errors) in layers/** and shared/**; warnings only in the legacy code (server/, app/, scripts/, tests/),
// which still has ~600 explicit `any`. To promote an area to errors, add its glob to STRICT once it is migrated.
import { createConfigForNuxt } from '@nuxt/eslint-config/flat'

const STRICT = ['layers/**/*.{ts,mts,vue,js,mjs}', 'shared/**/*.{ts,mts,vue,js,mjs}']

export default createConfigForNuxt({
  features: { stylistic: false }
}).then((configs) => {
  // Every rule the base configs enable as an error, to be downgraded to a warning outside STRICT.
  const errorRules = new Set()
  for (const config of configs) {
    for (const [name, setting] of Object.entries(config.rules ?? {})) {
      const severity = Array.isArray(setting) ? setting[0] : setting
      if (severity === 'error' || severity === 2) errorRules.add(name)
    }
  }

  const strictRules = {
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    '@typescript-eslint/consistent-type-imports': 'error',
    'no-console': ['error', { allow: ['warn', 'error'] }],
    eqeqeq: ['error', 'always']
  }

  return [
    { ignores: ['.nuxt/**', '.output/**', '.claude/**', 'node_modules/**', 'supabase/**', 'integrations/**', 'test-results/**', 'playwright-report/**', 'result.json', 'layers/core/server/shared/infrastructure/db/schema.ts'] },
    ...configs,
    {
      name: 'papeleria/strict',
      files: STRICT,
      rules: strictRules
    },
    {
      // F7-T12: reports are computed in SQL through Drizzle; no Supabase client, no paging loops (fetchAll).
      name: 'papeleria/reports-sql-only',
      files: ['layers/core/server/contexts/reports/**/*.ts'],
      rules: {
        'no-restricted-imports': ['error', { patterns: [{ regex: 'supabase', message: 'Los reportes leen con Drizzle y SQL (F7-T12).' }] }],
        'no-restricted-syntax': ['error', { selector: "CallExpression[callee.property.name='range']", message: 'Sin paginar en bucle: el cálculo va en SQL (F7-T12).' }]
      }
    },
    {
      name: 'papeleria/legacy-warnings',
      // Only TS/Vue files: the base configs scope their TypeScript rules to them, and enabling those on .js/.cjs breaks the parser.
      files: ['**/*.{ts,mts,vue}'],
      ignores: STRICT,
      rules: {
        ...Object.fromEntries([...errorRules].map((name) => [name, 'warn'])),
        '@typescript-eslint/no-explicit-any': 'warn',
        // Nuxt auto-imports (formatMoney, useRoute, ref…) are not globals ESLint knows; vue-tsc already reports
        // undefined names, as typescript-eslint recommends for TS code (F9-T1).
        'no-undef': 'off'
      }
    },
    {
      name: 'papeleria/legacy-warnings-js',
      files: ['**/*.{js,mjs,cjs}'],
      ignores: STRICT,
      // Core rules only (no plugin prefix): plugin rules need the TS parser.
      rules: Object.fromEntries([...errorRules].filter((name) => !name.includes('/')).map((name) => [name, 'warn']))
    },
    {
      // F9-T14: after the legacy blocks so it stays an error in app/ as well. The four files still over the limit
      // leave this list in F9-T3/T9, when they are split.
      name: 'papeleria/vue-size',
      files: ['app/**/*.vue', 'layers/**/*.vue'],
      ignores: ['app/pages/utiles.vue', 'app/pages/stock-ai.vue', 'app/components/stock-ai/QuotesView.vue', 'app/components/stock-ai/SalesSuggestedView.vue'],
      rules: {
        'max-lines': ['error', { max: 500, skipBlankLines: false, skipComments: false }]
      }
    },
    {
      // F9-T14: icons are <UIcon> (bundled lucide); <svg> only in the brand mark and in real charts.
      name: 'papeleria/no-hand-written-icons',
      files: ['app/**/*.vue', 'layers/**/*.vue'],
      ignores: [
        'app/components/BrandLogo.vue',
        'app/components/reports/ExecutiveTrendChart.vue',
        'app/pages/utiles.vue',
        'app/pages/stock-ai.vue',
        'app/components/stock-ai/**'
      ],
      rules: {
        'vue/no-restricted-html-elements': ['error', { element: 'svg', message: 'Usa <UIcon> (F9-T14).' }]
      }
    }
  ]
})
