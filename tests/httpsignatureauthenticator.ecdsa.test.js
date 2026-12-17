import { before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import Logger from 'pino'

import { HTTPSignatureAuthenticator } from '../lib/httpsignatureauthenticator.js'
import { HTTPSignature } from '../lib/httpsignature.js'
import { Digester } from '../lib/digester.js'
import { UrlFormatter } from '../lib/urlformatter.js'

const origin = 'https://verifier.example'
const actorId = 'https://signer.example/user/signer'
const keyId = `${actorId}#main-key`
const algorithms = [
  { algorithm: 'ecdsa-p256-sha256', namedCurve: 'prime256v1', hash: 'sha256', length: 64 },
  { algorithm: 'ecdsa-p384-sha384', namedCurve: 'secp384r1', hash: 'sha384', length: 96 }
]

function signedRequest (config, keys, {
  method = 'GET',
  algorithm = config.algorithm,
  hash = config.hash,
  dsaEncoding = 'ieee-p1363',
  transformSignature = signature => signature
} = {}) {
  const originalUrl = method === 'POST'
    ? '/user/receiver/inbox'
    : '/user/receiver/outbox?cursor=next&limit=10'
  const headers = { host: new URL(origin).host }
  const components = ['@method', '@target-uri']
  const lines = [
    `"@method": ${method}`,
    `"@target-uri": ${origin}${originalUrl}`
  ]
  let rawBody
  if (method === 'POST') {
    rawBody = Buffer.from(JSON.stringify({ type: 'Create' }))
    const digest = crypto.createHash('sha256').update(rawBody).digest('base64')
    headers['content-digest'] = `sha-256=:${digest}:`
    components.push('content-digest')
    lines.push(`"content-digest": ${headers['content-digest']}`)
  }
  let parameters = `(${components.map(component => `"${component}"`).join(' ')});created=${Math.floor(Date.now() / 1000)};keyid="${keyId}"`
  if (algorithm !== null) {
    parameters += `;alg="${algorithm}"`
  }
  lines.push(`"@signature-params": ${parameters}`)
  const data = Buffer.from(lines.join('\n'))
  const signature = crypto.sign(hash, data, { key: keys.privateKey, dsaEncoding })
  assert.ok(crypto.verify(hash, data, { key: keys.publicKey, dsaEncoding }, signature))
  if (dsaEncoding === 'ieee-p1363') {
    assert.equal(signature.length, config.length)
  }
  headers['signature-input'] = `sig1=${parameters}`
  headers.signature = `sig1=:${transformSignature(signature).toString('base64')}:`
  return {
    method,
    originalUrl,
    headers,
    rawHeaders: Object.entries(headers).flat(),
    rawBody,
    get (name) {
      return this.headers[name.toLowerCase()]
    },
    app: {
      locals: {
        origin,
        formatter: new UrlFormatter(origin),
        bots: {},
        domainBlocker: { async isBlocked (url) { return false } }
      }
    }
  }
}

async function assertAuthentication (t, req, publicKey, expectedStatus = null, refreshedKey = publicKey) {
  const logger = Logger({ level: 'silent' })
  const getPublicKey = t.mock.fn(async (id, useCache = true) => {
    assert.equal(id, keyId)
    return { actorId, publicKey: useCache ? publicKey : refreshedKey }
  })
  const authenticator = new HTTPSignatureAuthenticator(
    { getPublicKey },
    new HTTPSignature(logger),
    new Digester(logger),
    logger
  )
  const next = t.mock.fn()

  await authenticator.authenticate(req, {}, next)

  assert.equal(next.mock.callCount(), 1)
  const [err] = next.mock.calls[0].arguments
  if (expectedStatus === null) {
    assert.ifError(err)
    assert.equal(req.auth?.subject, actorId)
  } else {
    assert.ok(err, 'expected authentication to fail')
    assert.equal(err.status, expectedStatus)
    assert.equal(req.auth?.subject, undefined)
  }
  return getPublicKey.mock.calls.map(call => call.arguments)
}

describe('HTTPSignatureAuthenticator RFC 9421 ECDSA verification', () => {
  for (const config of algorithms) {
    describe(config.algorithm, () => {
      let keys
      let otherKeys

      before(() => {
        keys = crypto.generateKeyPairSync('ec', { namedCurve: config.namedCurve })
        otherKeys = crypto.generateKeyPairSync('ec', { namedCurve: config.namedCurve })
      })

      for (const method of ['GET', 'POST']) {
        for (const algorithm of [config.algorithm, null]) {
          it(`authenticates ${method} ${algorithm === null ? 'without' : 'with'} an alg parameter`, async t => {
            const req = signedRequest(config, keys, { method, algorithm })

            const calls = await assertAuthentication(t, req, keys.publicKey)

            assert.deepEqual(calls, [[keyId, true]])
          })
        }
      }

      const rejections = [
        {
          name: 'rejects a tampered signature after refreshing the key',
          options: {
            transformSignature (signature) {
              const changed = Buffer.from(signature)
              changed[0] ^= 1
              return changed
            }
          },
          refresh: true
        },
        {
          name: 'rejects a signature from a different key on the same curve',
          wrongKey: true,
          refresh: true
        },
        {
          name: 'rejects a changed method',
          change (req) { req.method = 'HEAD' }
        },
        {
          name: 'rejects a changed target URI query',
          change (req) { req.originalUrl += '&view=compact' }
        },
        {
          name: 'rejects a changed POST body',
          options: { method: 'POST' },
          change (req) { req.rawBody = Buffer.from(JSON.stringify({ type: 'Delete' })) }
        },
        ...[config.algorithm, null].map(algorithm => ({
          name: `rejects the wrong hash ${algorithm === null ? 'without' : 'with'} an alg parameter`,
          options: { algorithm, hash: config.hash === 'sha256' ? 'sha384' : 'sha256' }
        })),
        {
          name: 'rejects an alg parameter for the other EC curve',
          options: { algorithm: algorithms.find(other => other !== config).algorithm }
        },
        ...[config.algorithm, null].map(algorithm => ({
          name: `rejects DER signatures ${algorithm === null ? 'without' : 'with'} an alg parameter`,
          options: { algorithm, dsaEncoding: 'der' }
        })),
        {
          name: 'rejects a truncated signature',
          options: { transformSignature: signature => signature.subarray(0, -1) }
        },
        {
          name: 'rejects an oversized signature',
          options: { transformSignature: signature => Buffer.concat([signature, Buffer.from([0])]) }
        }
      ]

      for (const scenario of rejections) {
        it(scenario.name, async t => {
          const req = signedRequest(config, keys, scenario.options)
          scenario.change?.(req)
          const control = signedRequest(config, keys, {
            method: scenario.options?.method,
            algorithm: scenario.options?.algorithm === null ? null : config.algorithm
          })
          await assertAuthentication(t, control, keys.publicKey)

          const calls = await assertAuthentication(t, req, scenario.wrongKey ? otherKeys.publicKey : keys.publicKey, 401)

          if (scenario.refresh) {
            assert.deepEqual(calls, [[keyId, true], [keyId, false]])
          }
        })
      }

      it('authenticates after refreshing a stale key on the same curve', async t => {
        await assertAuthentication(t, signedRequest(config, keys), keys.publicKey)
        const req = signedRequest(config, keys)

        const calls = await assertAuthentication(t, req, otherKeys.publicKey, null, keys.publicKey)

        assert.deepEqual(calls, [[keyId, true], [keyId, false]])
      })
    })
  }

  for (const algorithm of ['ecdsa-p256-sha256', null]) {
    it(`rejects secp256k1 ${algorithm === null ? 'without' : 'with'} an alg parameter`, async t => {
      const config = algorithms[0]
      const supportedKeys = crypto.generateKeyPairSync('ec', { namedCurve: config.namedCurve })
      const keys = crypto.generateKeyPairSync('ec', { namedCurve: 'secp256k1' })
      const req = signedRequest(config, keys, { algorithm })
      await assertAuthentication(t, signedRequest(config, supportedKeys, { algorithm }), supportedKeys.publicKey)

      await assertAuthentication(t, req, keys.publicKey, 401)
    })
  }
})
