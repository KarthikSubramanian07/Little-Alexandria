import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['{server,shared,src}/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['server/**', 'shared/**', 'src/**'],
      exclude: [
        '**/*.test.*',
        '**/test/**',
        'src/routeTree.gen.ts',
        'server/sources/fixtures-data.ts',
      ],
    },
  },
})
