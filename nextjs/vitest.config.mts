import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url))
const expenses = path('../expenses/src')

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\/(.*)$/, replacement: `${path('./src')}/$1` },
      // The parity test runs the original tools from the expenses app.
      { find: /^@shared\/(.*)$/, replacement: `${expenses}/shared/$1` },
      { find: /^@stores\/(.*)$/, replacement: `${expenses}/stores/$1` },
      {
        find: /^@features\/(.*)$/,
        replacement: `${expenses}/features/$1`,
      },
    ],
  },
  test: {
    include: ['tests/**/*.test.{ts,mjs}'],
    env: { TZ: 'Europe/Chisinau' },
  },
})
