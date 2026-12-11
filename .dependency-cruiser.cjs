// D25 · Layer rules of docs/arquitectura.md §4. Run with `pnpm depcruise`; a violation breaks CI.
//
// Layout the rules assume (per layer `layers/<layer>/server/`):
//   contexts/<ctx>/domain/            pure model, imports nothing outside itself and shared/domain
//   contexts/<ctx>/application/       use cases + ports (ports.ts or ports/), imports domain and ports only
//   contexts/<ctx>/infrastructure/    implements the ports
//   contexts/<ctx>/index.ts           public API: the only file other code may import from this context
//   shared/domain/                    cross-context domain primitives (tenant, money, quantity)

const CONTEXT = '^layers/[^/]+/server/contexts'
const SHARED_DOMAIN = '^layers/[^/]+/server/shared/domain/'

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'domain-isolated',
      severity: 'error',
      comment:
        'domain imports nothing outside its own domain/ and server/shared/domain (no Nuxt, h3, Supabase, OpenAI, zod or npm packages).',
      from: { path: `${CONTEXT}/([^/]+)/domain/` },
      to: {
        pathNot: [`${CONTEXT}/$1/domain/`, SHARED_DOMAIN]
      }
    },
    {
      name: 'application-only-domain-and-ports',
      severity: 'error',
      comment: 'application imports only its own domain, its ports (application/ports.ts or application/ports/) and shared/domain.',
      from: { path: `${CONTEXT}/([^/]+)/application/` },
      to: {
        pathNot: [
          `${CONTEXT}/$1/domain/`,
          `${CONTEXT}/$1/application/`,
          SHARED_DOMAIN
        ]
      }
    },
    {
      name: 'no-cross-context-internals',
      severity: 'error',
      comment: 'A context only imports another context through its index.ts, never its domain, application or infrastructure files.',
      from: { path: `${CONTEXT}/([^/]+)/` },
      to: {
        path: `${CONTEXT}/[^/]+/`,
        pathNot: [`${CONTEXT}/$1/`, `${CONTEXT}/[^/]+/index\\.ts$`]
      }
    },
    {
      name: 'no-external-context-internals',
      severity: 'error',
      comment: 'Code outside the contexts (modules, verticals, routes, app) only imports a context through its index.ts.',
      from: { pathNot: `${CONTEXT}/` },
      to: {
        path: `${CONTEXT}/[^/]+/`,
        pathNot: `${CONTEXT}/[^/]+/index\\.ts$`
      }
    },
    {
      name: 'core-not-to-modules-or-verticals',
      severity: 'error',
      comment: 'The core does not know optional modules or verticals (arquitectura §4.2).',
      from: { path: '^layers/core/' },
      to: { path: '^layers/(modules|verticals)/' }
    },
    {
      name: 'module-not-to-other-modules',
      severity: 'error',
      comment:
        'A module or vertical does not import another one; they talk through events (§4.2, F8-T13). No manifest declares ' +
        'dependsOn yet: when one does, allow exactly that pair here.',
      from: { path: '^layers/(modules|verticals)/([^/]+)/' },
      to: { path: '^layers/(modules|verticals)/', pathNot: '^layers/$1/$2/' }
    },
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      comment: 'Every import in layers/ and shared/ must resolve.',
      from: {},
      to: { couldNotResolve: true }
    }
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(\\.nuxt|\\.output|\\.claude|node_modules|playwright-report|test-results)/' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.layers.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types']
    }
  }
}
