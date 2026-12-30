import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Ten rounds of simultaneous writes on a real database take over 5 s on a busy machine.
    testTimeout: 30_000,
    // Files sharing a real database run one after the other: some rules count every row (20 custom fields at most).
    fileParallelism: !process.env.TEST_DATABASE_URL,
  },
})
