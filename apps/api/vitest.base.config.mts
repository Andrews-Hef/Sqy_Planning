import { defineConfig } from 'vitest/config'
import type { Reporter } from 'vitest/node'
import { testDatabaseUrl } from './scripts/test-database.mjs'

// Without it, every *.db.spec.ts would be skipped and the run would pass without checking anything.
testDatabaseUrl()

/** A skipped test is a failure here, whatever the reason. */
const nothingSkipped: Reporter = {
  onTestRunEnd(modules) {
    const skipped = modules.flatMap((m) => [...m.children.allTests()].filter((t) => !['passed', 'failed'].includes(t.result().state)).map((t) => `${m.relativeModuleId} > ${t.fullName}`))
    if (!skipped.length) return
    console.error(`\n${skipped.length} test(s) ignoré(s), donc rien de vérifié :\n${skipped.join('\n')}`)
    process.exitCode = 1
  },
}

/** Tests on a real database: npm run test:base, at the root. */
export default defineConfig({
  test: {
    include: ['src/**/*.db.spec.ts', 'src/**/*.e2e.ts'],
    setupFiles: ['src/__tests__/clean-base.ts'],
    reporters: ['default', nothingSkipped],
    // One database for all: one file after the other. Generous delays, for a slow machine.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
})
