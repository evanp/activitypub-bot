import { before, describe, it } from 'node:test'
import assert from 'node:assert'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const BIN = resolve(__dirname, '..', 'bin', 'activitypub-bot.js')
const BASIC_BLOCKLIST = resolve(__dirname, 'fixtures', 'blocklist-basic.csv')
const TEST_PORT = 9099
const TEST_ORIGIN = `http://localhost:${TEST_PORT}`

const WORKER_FLAGS = [
  ['--delivery', 'deliveryWorkerCount', 3],
  ['--distribution', 'distributionWorkerCount', 5],
  ['--fanout', 'fanoutWorkerCount', 7],
  ['--intake', 'intakeWorkerCount', 9],
  ['--fanout-public', 'fanoutPublicWorkerCount', 11],
  ['--deliver-public', 'deliverPublicWorkerCount', 13]
]

// Flag, app option, command-line value, expected value if different.
const FLAGS = [
  ['--database-url', 'databaseUrl', 'sqlite:cli.sqlite'],
  ['--origin', 'origin', 'https://cli.example'],
  ['--port', 'port', 9191],
  ['--bots-config-file', 'bots', resolve(__dirname, 'fixtures', 'startupbots.js'), ['startupbot']],
  ['--log-level', 'logLevel', 'debug'],
  ...WORKER_FLAGS,
  ['--index-file', 'indexFileName', 'custom-index.html'],
  ['--profile-file', 'profileFileName', 'custom-profile.html'],
  ['--allow-private', 'allowPrivateNetworkRequests', true],
  ['--redis-url', 'redisUrl', 'redis://cache.example:6379'],
  ['--trust-proxy', 'trustProxy', 2],
  ['--domain-block-list', 'domainBlockFileName', BASIC_BLOCKLIST]
]

function runScript (args, env = {}, nodeArgs = []) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [...nodeArgs, BIN, ...args], {
      env: { ...process.env, NODE_ENV: 'test', ...env }
    })
    let stdout = ''
    let stderr = ''
    proc.stdout.on('data', (data) => { stdout += data.toString() })
    proc.stderr.on('data', (data) => { stderr += data.toString() })
    proc.on('close', (exitCode) => resolve({ exitCode, stdout, stderr }))
    proc.on('error', reject)
  })
}

async function getAppOptions (args, env) {
  const preload = resolve(__dirname, 'fixtures', 'cli-app.js')
  const result = await runScript(args, env, ['--import', preload])
  assert.strictEqual(result.exitCode, 0, result.stderr)
  return JSON.parse(result.stdout)
}

async function waitForServer (port, timeout = 10000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    try {
      const res = await fetch(`http://localhost:${port}/livez`)
      if (res.ok) return
    } catch {
      // not ready yet
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('Server did not start in time')
}

describe('activitypub-bot CLI', () => {
  for (const help of ['--help', '-h']) {
    it(`${help} shows usage and lists all options`, async () => {
      const result = await runScript([help])
      assert.strictEqual(result.exitCode, 0, result.stderr)
      assert.match(result.stdout, /Usage:/)
      const flags = result.stdout.match(/--[a-z-]+|-h\b/g)
      assert.deepStrictEqual(new Set(flags), new Set([...FLAGS.map(([flag]) => flag), '-h', '--help']))
    })
  }

  describe('command-line options', () => {
    let options

    before(async () => {
      const args = FLAGS.flatMap(([flag, , value]) => value === true ? [flag] : [flag, String(value)])
      options = await getAppOptions(args, { ALLOW_PRIVATE: undefined })
    })

    for (const [flag, name, value, expected = value] of FLAGS) {
      it(`${flag} sets ${name}`, () => {
        assert.deepStrictEqual(options[name], expected)
      })
    }
  })

  describe('zero worker counts', () => {
    for (const [flag, name, value] of WORKER_FLAGS) {
      const variable = flag.slice(2).replaceAll('-', '_').toUpperCase()

      it(`${flag} 0 overrides ${variable}=${value}`, async () => {
        const options = await getAppOptions([flag, '0'], { [variable]: String(value) })
        assert.strictEqual(options[name], 0)
      })

      it(`${variable}=0 overrides the default`, async () => {
        const options = await getAppOptions([], { [variable]: '0' })
        assert.strictEqual(options[name], 0)
      })
    }
  })

  describe('server startup and shutdown', () => {
    let proc = null

    it('should start and respond to health checks', async () => {
      proc = spawn(process.execPath, [BIN, '--port', String(TEST_PORT), '--origin', TEST_ORIGIN,
        '--bots-config-file', resolve(__dirname, 'fixtures', 'startupbots.js')], {
        env: { ...process.env, NODE_ENV: 'test', LOG_LEVEL: 'info' }
      })
      proc.stderr.on('data', () => {})
      await waitForServer(TEST_PORT)
      const res = await fetch(`http://localhost:${TEST_PORT}/livez`)
      assert.strictEqual(res.status, 200)
    })

    it('should respond to readyz', async () => {
      const res = await fetch(`http://localhost:${TEST_PORT}/readyz`)
      assert.strictEqual(res.status, 200)
    })

    it('should initialize bot networking', async () => {
      const res = await fetch(`${TEST_ORIGIN}/user/startupbot`)
      assert.strictEqual(res.status, 200)
      const actor = await res.json()
      assert.strictEqual(actor.name, 'Network initialized')
    })

    it('should shut down gracefully on SIGTERM', async () => {
      const exitPromise = new Promise((resolve) => proc.on('close', resolve))
      proc.kill('SIGTERM')
      const exitCode = await exitPromise
      assert.strictEqual(exitCode, 0)
      proc = null
    })
  })

  describe('with a domain block list file', () => {
    const port = 9100
    const origin = `http://localhost:${port}`
    let proc = null

    it('should start when --domain-block-list is passed', async () => {
      proc = spawn(
        process.execPath,
        [BIN, '--port', String(port), '--origin', origin, '--domain-block-list', BASIC_BLOCKLIST],
        { env: { ...process.env, NODE_ENV: 'test', LOG_LEVEL: 'info' } }
      )
      proc.stderr.on('data', () => {})
      await waitForServer(port)
      const res = await fetch(`http://localhost:${port}/livez`)
      assert.strictEqual(res.status, 200)
    })

    it('should shut down gracefully on SIGTERM', async () => {
      const exitPromise = new Promise((resolve) => proc.on('close', resolve))
      proc.kill('SIGTERM')
      const exitCode = await exitPromise
      assert.strictEqual(exitCode, 0)
      proc = null
    })
  })

  // Smoke/regression: with no enforcement path yet, this boots whether or not
  // DOMAIN_BLOCK_LIST is wired, so it guards against a crash rather than acting
  // as a TDD red.
  describe('with a DOMAIN_BLOCK_LIST env var', () => {
    const port = 9101
    const origin = `http://localhost:${port}`
    let proc = null

    it('should start when DOMAIN_BLOCK_LIST is set', async () => {
      proc = spawn(
        process.execPath,
        [BIN, '--port', String(port), '--origin', origin],
        { env: { ...process.env, NODE_ENV: 'test', LOG_LEVEL: 'info', DOMAIN_BLOCK_LIST: BASIC_BLOCKLIST } }
      )
      proc.stderr.on('data', () => {})
      await waitForServer(port)
      const res = await fetch(`http://localhost:${port}/livez`)
      assert.strictEqual(res.status, 200)
    })

    it('should shut down gracefully on SIGTERM', async () => {
      const exitPromise = new Promise((resolve) => proc.on('close', resolve))
      proc.kill('SIGTERM')
      const exitCode = await exitPromise
      assert.strictEqual(exitCode, 0)
      proc = null
    })
  })
})
