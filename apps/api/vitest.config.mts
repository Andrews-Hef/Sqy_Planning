import { defineConfig } from 'vitest/config'

// Ten rounds of simultaneous writes on a real database take over 5 s on a busy machine.
export default defineConfig({ test: { testTimeout: 30_000 } })
