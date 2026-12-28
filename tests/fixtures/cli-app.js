import { registerHooks } from 'node:module'

// Capture the CLI's configuration without opening a database or listening on a port.
const appURL = new URL('../../lib/app.js', import.meta.url).href
registerHooks({
  resolve (specifier, context, nextResolve) {
    const result = nextResolve(specifier, context)
    return result.url === appURL ? { url: import.meta.url, shortCircuit: true } : result
  }
})

export async function makeApp ({ bots, ...options }) {
  return {
    listen (port) {
      console.log(JSON.stringify({ ...options, bots: Object.keys(bots), port }))
    }
  }
}
