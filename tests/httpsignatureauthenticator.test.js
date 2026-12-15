import { describe, before, beforeEach, after, it } from 'node:test'
import assert from 'node:assert'

import { nockSetup, nockSignature, nockKeyRotate, nockFormat, nockMessageSignature, getPair } from '@evanp/activitypub-nock'
import crypto from 'node:crypto'
import Logger from 'pino'
import nock from 'nock'
import { base58btc } from 'multiformats/bases/base58'

import { KeyStorage } from '../lib/storage/keystorage.js'
import { HTTPSignature } from '../lib/httpsignature.js'
import { HTTPSignatureAuthenticator } from '../lib/httpsignatureauthenticator.js'
import { Digester } from '../lib/digester.js'
import { RemoteKeyStorage } from '../lib/storage/remotekeystorage.js'
import { ActivityPubClient } from '../lib/activitypubclient.js'
import { DomainBlocker } from '../lib/domainblocker.js'
import { SafeFetcher } from '../lib/safefetcher.js'
import { UrlFormatter } from '../lib/urlformatter.js'
import as2 from '../lib/activitystreams.js'
import { RequestThrottler } from '../lib/requestthrottler.js'
import { RemoteObjectCache } from '../lib/storage/remoteobjectcache.js'
import { SignaturePolicyStorage } from '../lib/storage/signaturepolicystorage.js'

import { createMigratedTestConnection, cleanupTestData } from './utils/db.js'
import { signCavage } from './utils/cavage-signature.js'

function makeResponse () {
  const headers = new Map()
  return {
    set (name, value) {
      headers.set(name.toLowerCase(), String(value))
      return this
    },
    get (name) {
      return headers.get(name.toLowerCase())
    }
  }
}

describe('HTTPSignatureAuthenticator', async () => {
  const LOCAL_HOST = 'local.httpsignatureauthenticator.test'
  const REMOTE_HOST = 'social.httpsignatureauthenticator.test'
  const BLOCKED_HOST = 'blocked.httpsignatureauthenticator.test'
  const ED25519_HOST = 'ed25519.authentication.example'
  const origin = `https://${LOCAL_HOST}`
  const LOCAL_USER = 'httpsignatureauthtestlocal'
  const BLOCKED_USER_1 = 'httpsignatureauthblocked1'
  const BLOCKED_USER_2 = 'httpsignatureauthblocked2'
  const BLOCKED_USER_3 = 'httpsignatureauthblocked3'
  const REMOTE_USER_1 = 'httpsignatureauthremote1'
  const REMOTE_USER_2 = 'httpsignatureauthremote2'
  const REMOTE_USER_3 = 'httpsignatureauthremote3'
  const REMOTE_USER_4 = 'httpsignatureauthremote4'
  const REMOTE_USER_6 = 'httpsignatureauthremote6'
  const REMOTE_USER_7 = 'httpsignatureauthremote7'
  const REMOTE_USER_8 = 'httpsignatureauthremote8'
  const TEST_USERNAMES = [LOCAL_USER]
  const OUTBOX_PATH = `/user/${LOCAL_USER}/outbox`
  const OUTBOX_URL = `${origin}${OUTBOX_PATH}`
  const INBOX_PATH = `/user/${LOCAL_USER}/inbox`

  function nockSignatureDefault (params) {
    return nockSignature({ ...params, domain: params.domain ?? REMOTE_HOST })
  }

  function nockFormatDefault (params) {
    return nockFormat({ ...params, domain: params.domain ?? REMOTE_HOST })
  }

  function nockKeyRotateDefault (username, domain = REMOTE_HOST) {
    return nockKeyRotate(username, domain)
  }

  let authenticator = null
  let logger = null
  let signer = null
  let digester = null
  let formatter = null
  let remoteKeyStorage = null
  let connection = null
  const next = (err) => {
    if (err) {
      assert.fail(`Failed to authenticate: ${err.message}`)
    } else {
      assert.ok(true, 'Authenticated successfully')
    }
  }
  const failNext = (err) => {
    if (err) {
      assert.strictEqual(err.status, 401, `expected status 401, got ${err.status}`)
    } else {
      assert.fail('Passed through an incorrect request')
    }
  }
  const blockedNext = (err) => {
    if (err) {
      assert.strictEqual(err.status, 403, `expected status 403, got ${err.status}`)
    } else {
      assert.fail('Passed through a request from a blocked domain')
    }
  }
  const domainBlocker = {
    isBlocked: async (url) => String(url).includes(BLOCKED_HOST)
  }
  before(async () => {
    logger = Logger({
      level: 'silent'
    })
    connection = await createMigratedTestConnection()
    await cleanupTestData(connection, {
      usernames: TEST_USERNAMES,
      localDomain: LOCAL_HOST,
      remoteDomains: [REMOTE_HOST, BLOCKED_HOST, ED25519_HOST]
    })
    signer = new HTTPSignature(logger)
    digester = new Digester(logger)
    formatter = new UrlFormatter(origin)
    const keyStorage = new KeyStorage(connection, logger)
    const throttler = new RequestThrottler(connection, logger)
    const remoteObjectCache = new RemoteObjectCache(connection, logger)
    const policyStorage = new SignaturePolicyStorage(connection, logger)
    const client = new ActivityPubClient(keyStorage, formatter, signer, digester, logger, throttler, remoteObjectCache, policyStorage, new SafeFetcher(new DomainBlocker(null, connection, logger), { allowPrivate: true }), new DomainBlocker(null, connection, logger))
    remoteKeyStorage = new RemoteKeyStorage(client, connection, logger)
    nockSetup(REMOTE_HOST)
    nockSetup(BLOCKED_HOST)
  })

  after(async () => {
    await cleanupTestData(connection, {
      usernames: TEST_USERNAMES,
      localDomain: LOCAL_HOST,
      remoteDomains: [REMOTE_HOST, BLOCKED_HOST, ED25519_HOST]
    })
    await connection.close()
  })

  it('can initialize', async () => {
    authenticator = new HTTPSignatureAuthenticator(
      remoteKeyStorage,
      signer,
      digester,
      logger)
  })

  it('can authenticate a valid GET request', async () => {
    const username = REMOTE_USER_1
    const date = new Date().toUTCString()
    const signature = await nockSignatureDefault({
      url: OUTBOX_URL,
      date,
      username
    })
    const headers = {
      date,
      signature,
      host: URL.parse(origin).host
    }
    const method = 'GET'
    const originalUrl = OUTBOX_PATH
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, next)
  })

  it('can authenticate a valid GET request with parameters', async () => {
    const lname = LOCAL_USER
    const username = REMOTE_USER_1
    const date = new Date().toUTCString()
    const signature = await nockSignatureDefault({
      url: `${origin}/.well-known/webfinger?resource=acct:${lname}@${LOCAL_HOST}`,
      date,
      username
    })
    const headers = {
      date,
      signature,
      host: URL.parse(origin).host
    }
    const method = 'GET'
    const originalUrl = `/.well-known/webfinger?resource=acct:${lname}@${LOCAL_HOST}`
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, next)
  })

  it('can authenticate a valid GET request after key rotation', async () => {
    const username = REMOTE_USER_2
    const date = new Date().toUTCString()
    const signature = await nockSignatureDefault({
      url: OUTBOX_URL,
      date,
      username
    })
    const headers = {
      date,
      signature,
      host: URL.parse(origin).host
    }
    const method = 'GET'
    const originalUrl = OUTBOX_PATH
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, next)
    await nockKeyRotateDefault(username)
    const date2 = new Date().toUTCString()
    const signature2 = await nockSignatureDefault({
      url: OUTBOX_URL,
      date: date2,
      username
    })
    const headers2 = {
      date: date2,
      signature: signature2,
      host: URL.parse(origin).host
    }
    const req2 = {
      headers: headers2,
      rawHeaders: Object.entries(headers2).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req2, res, next)
  })

  it('can authenticate a valid POST request', async () => {
    const username = REMOTE_USER_3
    const type = 'Activity'
    const activity = await as2.import({
      id: nockFormatDefault({ username, type }),
      type
    })
    const rawBody = Buffer.from(await activity.write(), 'utf8')
    const digest = await digester.digest(rawBody)
    const date = new Date().toUTCString()
    const method = 'POST'
    const originalUrl = INBOX_PATH
    const signature = await nockSignatureDefault({
      username,
      url: `${origin}${originalUrl}`,
      date,
      digest,
      method
    })
    const headers = {
      date,
      signature,
      host: URL.parse(origin).host,
      digest
    }
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      rawBody,
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, next)
  })

  it('skips a request that is not signed', async () => {
    const date = new Date().toUTCString()
    const method = 'GET'
    const originalUrl = OUTBOX_PATH
    const headers = {
      date,
      host: URL.parse(origin).host
    }
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, next)
  })

  it('can refuse a request signed with the wrong key', async () => {
    const username = REMOTE_USER_1
    const date = new Date().toUTCString()
    const signature = await nockSignatureDefault({
      url: OUTBOX_URL,
      date,
      username
    })
    const headers = {
      date,
      signature,
      host: URL.parse(origin).host
    }
    const method = 'GET'
    const originalUrl = OUTBOX_PATH
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, next)
  })

  it('can refuse a request with a bad digest', async () => {
    const username = REMOTE_USER_3
    const type = 'Activity'
    const activity = await as2.import({
      id: nockFormatDefault({ username, type }),
      type
    })
    const rawBody = Buffer.from(await activity.write(), 'utf8')
    const digest = await digester.digest(Buffer.from('This does not match the rawBody', 'utf8'))
    const date = new Date().toUTCString()
    const method = 'POST'
    const originalUrl = INBOX_PATH
    const signature = await nockSignatureDefault({
      username,
      url: `${origin}${originalUrl}`,
      date,
      digest,
      method
    })
    const headers = {
      date,
      signature,
      host: URL.parse(origin).host,
      digest
    }
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      rawBody,
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, failNext)
  })

  it('can refuse a request with a missing digest', async () => {
    const username = REMOTE_USER_3
    const type = 'Activity'
    const activity = await as2.import({
      id: nockFormatDefault({ username, type }),
      type
    })
    const rawBody = Buffer.from(await activity.write(), 'utf8')
    const date = new Date().toUTCString()
    const method = 'POST'
    const originalUrl = INBOX_PATH
    const signature = await nockSignatureDefault({
      username,
      url: `${origin}${originalUrl}`,
      date,
      method
    })
    const headers = {
      date,
      signature,
      host: URL.parse(origin).host
    }
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      rawBody,
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, failNext)
  })

  it('can refuse a request with a missing date', async () => {
    const username = REMOTE_USER_1
    const date = new Date().toUTCString()
    const signature = await nockSignatureDefault({
      url: OUTBOX_URL,
      date,
      username
    })
    const headers = {
      signature,
      host: URL.parse(origin).host
    }
    const method = 'GET'
    const originalUrl = OUTBOX_PATH
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, failNext)
  })

  it('can refuse a request with a badly formatted date', async () => {
    const username = REMOTE_USER_1
    const date = '3 Prairial CCXXXIII 14:00:35'
    const signature = await nockSignatureDefault({
      url: OUTBOX_URL,
      date,
      username
    })
    const headers = {
      signature,
      host: URL.parse(origin).host
    }
    const method = 'GET'
    const originalUrl = OUTBOX_PATH
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, failNext)
  })

  it('can refuse a request with a past date outside of the skew window', async () => {
    const username = REMOTE_USER_1
    // 10 days ago
    const date = (new Date(Date.now() - 10 * 24 * 60 * 60 * 1000)).toUTCString()
    logger.debug(date)
    const signature = await nockSignatureDefault({
      url: OUTBOX_URL,
      date,
      username
    })
    const headers = {
      signature,
      host: URL.parse(origin).host
    }
    const method = 'GET'
    const originalUrl = OUTBOX_PATH
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, failNext)
  })

  it('skips signature check for a bot with checkSignature false', async () => {
    const username = 'no-check-bot'
    const originalUrl = `/user/${username}/outbox`
    const method = 'GET'
    const headers = {
      date: new Date().toUTCString(),
      signature: 'NOT_A_SIGNATURE',
      host: URL.parse(origin).host
    }
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: {
        locals: {
          formatter,
          origin,
          bots: {
            [username]: { checkSignature: false }
          },
          domainBlocker
        }
      }
    }
    const res = makeResponse()
    await authenticator.authenticate(req, res, next)
  })

  it('can authenticate a valid RFC 9421 GET request with a full key URL', async () => {
    const username = REMOTE_USER_4
    const keyId = nockFormatDefault({ username, key: true })
    const url = OUTBOX_URL
    const { 'signature-input': signatureInput, signature } = await nockMessageSignature({
      url,
      username,
      keyId,
      domain: REMOTE_HOST
    })
    const headers = {
      'signature-input': signatureInput,
      signature,
      host: URL.parse(origin).host
    }
    const method = 'GET'
    const originalUrl = OUTBOX_PATH
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, next)
  })

  it('can authenticate a valid RFC 9421 GET request with an Ed25519 Multikey in authentication', async t => {
    const actorPath = '/user/signer'
    const actorId = `https://${ED25519_HOST}${actorPath}`
    const keyId = `${actorId}#ed25519-key`
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519')
    const publicKeyMultibase = base58btc.encode(Buffer.concat([
      Buffer.from([0xed, 0x01]),
      Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url')
    ]))
    const interceptor = nock(`https://${ED25519_HOST}`)
      .get(actorPath)
      .twice()
    const scope = interceptor.reply(200, {
      '@context': [
        'https://www.w3.org/ns/activitystreams',
        'https://w3id.org/security/v1',
        'https://www.w3.org/ns/cid/v1'
      ],
      id: actorId,
      type: 'Person',
      authentication: [{
        id: keyId,
        type: 'Multikey',
        controller: actorId,
        publicKeyMultibase
      }]
    }, {
      'Content-Type': 'application/activity+json',
      'Cache-Control': 'no-store'
    })
    t.after(() => nock.removeInterceptor(interceptor))
    const parameters = `("@method" "@target-uri");keyid="${keyId}";alg="ed25519";created=${Math.floor(Date.now() / 1000)}`
    const signatureBase = [
      '"@method": GET',
      `"@target-uri": ${OUTBOX_URL}`,
      `"@signature-params": ${parameters}`
    ].join('\n')
    const bytes = crypto.sign(null, Buffer.from(signatureBase), privateKey)
    const headers = {
      'signature-input': `sig1=${parameters}`,
      signature: `sig1=:${bytes.toString('base64')}:`,
      host: new URL(origin).host
    }
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl: OUTBOX_PATH,
      method: 'GET',
      get (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    const next = t.mock.fn()

    await authenticator.authenticate(req, makeResponse(), next)

    assert.strictEqual(next.mock.callCount(), 1)
    const [err] = next.mock.calls[0].arguments
    assert.ifError(err)
    assert.strictEqual(req.auth.subject, actorId)
    assert.ok(scope.isDone())
  })

  it('can authenticate a valid RFC 9421 POST request with a full key URL', async () => {
    const username = REMOTE_USER_6
    const type = 'Activity'
    const activity = await as2.import({
      id: nockFormatDefault({ username, type }),
      type
    })
    const rawBody = Buffer.from(await activity.write(), 'utf8')
    const hash = crypto.createHash('sha256').update(rawBody).digest('base64')
    const contentDigest = `sha-256=:${hash}:`
    const keyId = nockFormatDefault({ username, key: true })
    const method = 'POST'
    const originalUrl = INBOX_PATH
    const { 'signature-input': signatureInput, signature } = await nockMessageSignature({
      method,
      url: `${origin}${originalUrl}`,
      contentDigest,
      username,
      keyId,
      domain: REMOTE_HOST
    })
    const headers = {
      'signature-input': signatureInput,
      signature,
      'content-digest': contentDigest,
      host: URL.parse(origin).host
    }
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      rawBody,
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, next)
  })

  it('can authenticate a valid draft-cavage GET request after key rotation', async () => {
    const username = REMOTE_USER_7
    const date = new Date().toUTCString()
    const signature = await nockSignatureDefault({ url: OUTBOX_URL, date, username })
    const headers = {
      date,
      signature,
      host: URL.parse(origin).host
    }
    const method = 'GET'
    const originalUrl = OUTBOX_PATH
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, next)
    await nockKeyRotateDefault(username)
    const date2 = new Date().toUTCString()
    const signature2 = await nockSignatureDefault({ url: OUTBOX_URL, date: date2, username })
    const headers2 = {
      date: date2,
      signature: signature2,
      host: URL.parse(origin).host
    }
    const req2 = {
      headers: headers2,
      rawHeaders: Object.entries(headers2).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req2, res, next)
  })

  it('can authenticate a valid RFC 9421 GET request after key rotation', async () => {
    const username = REMOTE_USER_8
    const keyId = nockFormatDefault({ username, key: true })
    const url = OUTBOX_URL
    const { 'signature-input': signatureInput, signature } = await nockMessageSignature({
      url,
      username,
      keyId,
      domain: REMOTE_HOST
    })
    const headers = {
      'signature-input': signatureInput,
      signature,
      host: URL.parse(origin).host
    }
    const method = 'GET'
    const originalUrl = OUTBOX_PATH
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, next)
    await nockKeyRotateDefault(username)
    const { 'signature-input': signatureInput2, signature: signature2 } = await nockMessageSignature({
      url,
      username,
      keyId,
      domain: REMOTE_HOST
    })
    const headers2 = {
      'signature-input': signatureInput2,
      signature: signature2,
      host: URL.parse(origin).host
    }
    const req2 = {
      headers: headers2,
      rawHeaders: Object.entries(headers2).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req2, res, next)
  })

  it('can refuse a request with a future date outside of the skew window', async () => {
    const username = REMOTE_USER_1
    // 10 days from now
    const date = (new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)).toUTCString()
    logger.debug(date)
    const signature = await nockSignatureDefault({
      url: OUTBOX_URL,
      date,
      username
    })
    const headers = {
      signature,
      host: URL.parse(origin).host
    }
    const method = 'GET'
    const originalUrl = OUTBOX_PATH
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, failNext)
  })

  it('refuses a GET request signed by a blocked domain', async () => {
    const username = BLOCKED_USER_1
    const date = new Date().toUTCString()
    const signature = await nockSignature({
      url: OUTBOX_URL,
      date,
      username,
      domain: BLOCKED_HOST
    })
    const headers = {
      date,
      signature,
      host: URL.parse(origin).host
    }
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl: OUTBOX_PATH,
      method: 'GET',
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, blockedNext)
  })

  it('refuses a POST request signed by a blocked domain', async () => {
    const username = BLOCKED_USER_2
    const type = 'Activity'
    const activity = await as2.import({
      id: nockFormat({ username, type, domain: BLOCKED_HOST }),
      type
    })
    const rawBody = Buffer.from(await activity.write(), 'utf8')
    const digest = await digester.digest(rawBody)
    const date = new Date().toUTCString()
    const method = 'POST'
    const originalUrl = INBOX_PATH
    const signature = await nockSignature({
      username,
      url: `${origin}${originalUrl}`,
      date,
      digest,
      method,
      domain: BLOCKED_HOST
    })
    const headers = {
      date,
      signature,
      host: URL.parse(origin).host,
      digest
    }
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl,
      method,
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      rawBody,
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, blockedNext)
  })

  it('refuses an RFC 9421 GET request signed by a blocked domain', async () => {
    const username = BLOCKED_USER_3
    const keyId = nockFormat({ username, key: true, domain: BLOCKED_HOST })
    const url = OUTBOX_URL
    const { 'signature-input': signatureInput, signature } = await nockMessageSignature({
      url,
      username,
      keyId,
      domain: BLOCKED_HOST
    })
    const headers = {
      'signature-input': signatureInput,
      signature,
      host: URL.parse(origin).host
    }
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl: OUTBOX_PATH,
      method: 'GET',
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, blockedNext)
  })

  it('refuses a blocked domain before fetching its key', async () => {
    const date = new Date().toUTCString()
    const keyId = `https://${BLOCKED_HOST}/users/nokey#main-key`
    const signature =
      `keyId="${keyId}",algorithm="rsa-sha256",` +
      'headers="(request-target) host date",signature="bm90LWEtc2lnbmF0dXJl"'
    const headers = {
      date,
      signature,
      host: URL.parse(origin).host
    }
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl: OUTBOX_PATH,
      method: 'GET',
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, blockedNext)
  })

  it('allows a request from a non-blocked domain when a domain blocker is present', async () => {
    const username = REMOTE_USER_1
    const date = new Date().toUTCString()
    const signature = await nockSignatureDefault({
      url: OUTBOX_URL,
      date,
      username
    })
    const headers = {
      date,
      signature,
      host: URL.parse(origin).host
    }
    const res = makeResponse()
    const req = {
      headers,
      rawHeaders: Object.entries(headers).flat(),
      originalUrl: OUTBOX_PATH,
      method: 'GET',
      get: function (name) {
        return this.headers[name.toLowerCase()]
      },
      app: { locals: { formatter, origin, bots: {}, domainBlocker } }
    }
    await authenticator.authenticate(req, res, next)
  })
})

describe('HTTPSignatureAuthenticator Draft Cavage key refresh', () => {
  it('does not revalidate a failed signature when refreshed key material is unchanged', async t => {
    const origin = 'https://authenticator.example'
    const host = new URL(origin).host
    const path = '/inbox'
    const actorId = 'https://key-rotation.example/actors/signer'
    const keyId = `${actorId}#main-key`
    const keys = await getPair('signer', 'key-rotation.example')
    const unrelatedKeys = await getPair('unrelated-signer', 'key-rotation.example')
    const cachedKey = crypto.createPublicKey(keys.publicKey)
    const refreshedKey = crypto.createPublicKey(keys.publicKey)

    assert.notStrictEqual(cachedKey, refreshedKey)
    assert.ok(cachedKey.equals(refreshedKey))

    const logger = Logger({ level: 'silent' })
    const remoteKeyStorage = {
      getPublicKey: t.mock.fn(async (id, useCache = true) => {
        assert.strictEqual(id, keyId)
        return { actorId, publicKey: useCache ? cachedKey : refreshedKey }
      })
    }
    const signer = new HTTPSignature(logger)
    const validate = t.mock.method(signer, 'validate', signer.validate.bind(signer))
    const authenticator = new HTTPSignatureAuthenticator(
      remoteKeyStorage,
      signer,
      new Digester(logger),
      logger
    )
    const date = new Date().toUTCString()
    const signature = signCavage(
      unrelatedKeys.privateKey,
      `(request-target): get ${path}\nhost: ${host}\ndate: ${date}`,
      `keyId="${keyId}",algorithm="rsa-sha256",headers="(request-target) host date"`
    )
    const headers = { host, date, signature }
    const req = {
      method: 'GET',
      originalUrl: path,
      headers,
      rawHeaders: Object.entries(headers).flat(),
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
    const next = t.mock.fn()

    await authenticator.authenticate(req, makeResponse(), next)

    assert.strictEqual(next.mock.callCount(), 1)
    const [err] = next.mock.calls[0].arguments
    assert.ok(err)
    assert.strictEqual(err.status, 401)
    assert.strictEqual(req.auth?.subject, undefined)
    assert.deepStrictEqual(
      remoteKeyStorage.getPublicKey.mock.calls.map(call => call.arguments),
      [[keyId], [keyId, false]]
    )
    assert.strictEqual(validate.mock.callCount(), 1)
    assert.strictEqual(validate.mock.calls[0].arguments[0], cachedKey)
  })
})

describe('HTTPSignatureAuthenticator RFC 9421 request requirements', () => {
  const origin = 'https://authenticator.example'
  const domain = 'signer.authentication.example'
  const username = 'signer'
  const owner = `https://${domain}/user/${username}`
  const keyId = `${owner}#main-key`
  const path = '/user/receiver/outbox'
  const now = 1800000000
  let privateKey
  let authenticator

  before(async () => {
    const keys = await getPair(username, domain)
    privateKey = keys.privateKey
    const publicKey = crypto.createPublicKey(keys.publicKey)
    const logger = Logger({ level: 'silent' })
    const remoteKeyStorage = {
      async getPublicKey (id, cache = true) {
        assert.strictEqual(id, keyId)
        return { actorId: owner, publicKey }
      }
    }
    authenticator = new HTTPSignatureAuthenticator(
      remoteKeyStorage,
      new HTTPSignature(logger),
      new Digester(logger),
      logger
    )
  })

  beforeEach((t) => {
    t.mock.method(Date, 'now', () => now * 1000)
  })

  function makeRequest ({ signatureInput, signature, method = 'GET', originalUrl = path, contentDigest, rawBody }) {
    const headers = {
      host: new URL(origin).host,
      'signature-input': signatureInput,
      signature
    }
    if (contentDigest) {
      headers['content-digest'] = contentDigest
    }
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

  function signedRequest ({ originalUrl = path, created = now, label = 'sig1' } = {}) {
    const parameters = [`keyid="${keyId}"`, 'alg="rsa-v1_5-sha256"']
    if (created !== null) {
      parameters.push(`created=${created}`)
    }
    const signatureParams = `("@method" "@target-uri");${parameters.join(';')}`
    const signatureBase = [
      '"@method": GET',
      `"@target-uri": ${origin}${originalUrl}`,
      `"@signature-params": ${signatureParams}`
    ].join('\n')
    const bytes = crypto.sign('sha256', Buffer.from(signatureBase), {
      key: privateKey,
      padding: crypto.constants.RSA_PKCS1_PADDING
    })
    return makeRequest({
      originalUrl,
      signatureInput: `${label}=${signatureParams}`,
      signature: `${label}=:${bytes.toString('base64')}:`
    })
  }

  async function assertAuthentication (t, req, expectedStatus = null) {
    const next = t.mock.fn()
    await authenticator.authenticate(req, makeResponse(), next)
    assert.strictEqual(next.mock.callCount(), 1)
    const [err] = next.mock.calls[0].arguments
    if (expectedStatus === null) {
      assert.ifError(err)
      assert.strictEqual(req.auth.subject, owner)
    } else {
      assert.ok(err, 'expected authentication to fail')
      assert.strictEqual(err.status, expectedStatus)
      assert.strictEqual(req.auth?.subject, undefined)
    }
  }

  it('authenticates a signature with a fragment key ID', async (t) => {
    await assertAuthentication(t, signedRequest())
  })

  it('authenticates a signature covering a target URI with a query string', async (t) => {
    await assertAuthentication(t, signedRequest({ originalUrl: `${path}?cursor=next&limit=10` }))
  })

  it('authenticates a single signature with a different label', async (t) => {
    await assertAuthentication(t, signedRequest({ label: 'sender' }))
  })

  it('accepts a signature at the five-minute freshness boundary', async (t) => {
    await assertAuthentication(t, signedRequest({ created: now - 300 }))
  })

  it('accepts a signature at the five-minute future clock-skew boundary', async (t) => {
    await assertAuthentication(t, signedRequest({ created: now + 300 }))
  })

  it('authenticates a valid POST signature without an alg parameter', async (t) => {
    const originalUrl = '/user/receiver/inbox'
    const rawBody = Buffer.from(JSON.stringify({ type: 'Create' }), 'utf8')
    const contentDigest = `sha-256=:${crypto.createHash('sha256').update(rawBody).digest('base64')}:`
    const { 'signature-input': signatureInput, signature } = await nockMessageSignature({
      method: 'POST',
      url: `${origin}${originalUrl}`,
      username,
      domain,
      keyId,
      contentDigest,
      algorithm: null
    })
    assert.doesNotMatch(signatureInput, /;alg=/)
    const req = makeRequest({ signatureInput, signature, method: 'POST', originalUrl, contentDigest, rawBody })
    await assertAuthentication(t, req)
  })

  for (const { label, created } of [
    { label: 'rejects a signature without a created timestamp', created: null },
    { label: 'rejects a signature older than five minutes', created: now - 301 },
    { label: 'rejects a signature created too far in the future', created: now + 301 }
  ]) {
    it(label, async (t) => {
      await assertAuthentication(t, signedRequest({ created }), 401)
    })
  }

  it('rejects requests containing multiple signatures', async (t) => {
    const req = signedRequest({ label: 'first' })
    const other = signedRequest({ label: 'second' })
    const combined = makeRequest({
      signatureInput: `${req.headers['signature-input']}, ${other.headers['signature-input']}`,
      signature: `${req.headers.signature}, ${other.headers.signature}`
    })
    await assertAuthentication(t, combined, 401)
  })
})

describe('HTTPSignatureAuthenticator body validation', () => {
  const origin = 'https://authenticator.example'
  const host = new URL(origin).host
  const path = '/user/receiver/inbox'
  const owner = 'https://body-validation.example/user/signer'
  const keyId = `${owner}#main-key`
  const now = 1800000000
  const date = new Date(now * 1000).toUTCString()
  const body = JSON.stringify({ type: 'Create' })
  let privateKey
  let authenticator

  before(async () => {
    const keys = await getPair('signer', 'body-validation.example')
    privateKey = keys.privateKey
    const publicKey = crypto.createPublicKey(keys.publicKey)
    const logger = Logger({ level: 'silent' })
    const remoteKeyStorage = {
      async getPublicKey (id, cache = true) {
        assert.strictEqual(id, keyId)
        return { actorId: owner, publicKey }
      }
    }
    authenticator = new HTTPSignatureAuthenticator(
      remoteKeyStorage,
      new HTTPSignature(logger),
      new Digester(logger),
      logger
    )
  })

  beforeEach((t) => {
    t.mock.method(Date, 'now', () => now * 1000)
  })

  function signedRequest (format, method, scenario) {
    const hash = crypto.createHash('sha256').update(scenario.signedBody).digest('base64')
    const headers = { host, date }
    if (format === 'RFC 9421') {
      headers['content-digest'] = `sha-256=:${hash}:`
      const parameters = `("@method" "@target-uri" "content-digest");created=${now};keyid="${keyId}";alg="rsa-v1_5-sha256"`
      const signatureBase = [
        `"@method": ${method}`,
        `"@target-uri": ${origin}${path}`,
        `"content-digest": ${headers['content-digest']}`,
        `"@signature-params": ${parameters}`
      ].join('\n')
      const signature = crypto.sign('sha256', Buffer.from(signatureBase), {
        key: privateKey,
        padding: crypto.constants.RSA_PKCS1_PADDING
      })
      headers['signature-input'] = `sig1=${parameters}`
      headers.signature = `sig1=:${signature.toString('base64')}:`
    } else {
      headers.digest = `SHA-256=${hash}`
      const signatureBase = [
        `(request-target): ${method.toLowerCase()} ${path}`,
        `host: ${host}`,
        `date: ${date}`,
        `digest: ${headers.digest}`
      ].join('\n')
      headers.signature = signCavage(
        privateKey,
        signatureBase,
        `keyId="${keyId}",algorithm="rsa-sha256",headers="(request-target) host date digest"`
      )
    }
    const req = {
      method,
      originalUrl: path,
      headers,
      rawHeaders: Object.entries(headers).flat(),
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
    if (Object.hasOwn(scenario, 'rawBody')) {
      req.rawBody = scenario.rawBody
    }
    return req
  }

  const scenarios = [
    { label: 'accepts a signed empty body', signedBody: '', rawBody: Buffer.alloc(0) },
    { label: 'accepts a signed nonempty body', signedBody: body, rawBody: Buffer.from(body, 'utf8') },
    { label: 'rejects a missing body', signedBody: '', status: 400, detail: 'No body for request' },
    { label: 'rejects a null body', signedBody: '', rawBody: null, status: 400, detail: 'No body for request' },
    { label: 'rejects a signed body replaced with an empty body', signedBody: body, rawBody: Buffer.alloc(0), status: 401, detail: 'Digest mismatch' },
    { label: 'rejects a signed body removed from the request', signedBody: body, status: 400, detail: 'No body for request' },
    {
      label: 'digests raw bytes rather than decoded text',
      signedBody: Buffer.from([0x7b, 0xc3, 0x28, 0x7d]),
      rawBody: Buffer.from([0x7b, 0xc3, 0x28, 0x7d])
    },
    {
      label: 'rejects raw bytes that differ from the signed octets',
      signedBody: body,
      rawBody: Buffer.from(body + '\n', 'utf8'),
      status: 401,
      detail: 'Digest mismatch'
    }
  ]

  for (const format of ['RFC 9421', 'Draft Cavage']) {
    for (const method of ['POST', 'PUT', 'PATCH']) {
      for (const scenario of scenarios) {
        it(`${format} ${method} ${scenario.label}`, async (t) => {
          const req = signedRequest(format, method, scenario)
          const next = t.mock.fn()
          await authenticator.authenticate(req, makeResponse(), next)
          assert.strictEqual(next.mock.callCount(), 1)
          const [err] = next.mock.calls[0].arguments
          if (scenario.status) {
            assert.ok(err, 'expected authentication to fail')
            assert.strictEqual(err.status, scenario.status)
            assert.strictEqual(err.detail, scenario.detail)
            assert.strictEqual(req.auth?.subject, undefined)
          } else {
            assert.ifError(err)
            assert.strictEqual(req.auth?.subject, owner)
          }
        })
      }
    }
  }
})

describe('HTTPSignatureAuthenticator Draft Cavage timestamp freshness', () => {
  const origin = 'https://authenticator.example'
  const host = 'authenticator.example'
  const path = '/user/receiver/outbox'
  const owner = 'https://remote.example/user/signer'
  const keyId = `${owner}#main-key`
  const now = 1800000000
  const date = new Date(now * 1000).toUTCString()
  const target = `(request-target): get ${path}\nhost: ${host}`
  let privateKey
  let authenticator

  before(() => {
    const keys = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    })
    privateKey = keys.privateKey
    const publicKey = crypto.createPublicKey(keys.publicKey)
    const logger = Logger({ level: 'silent' })
    const remoteKeyStorage = {
      async getPublicKey (id, cache = true) {
        assert.strictEqual(id, keyId)
        return { actorId: owner, publicKey }
      }
    }
    authenticator = new HTTPSignatureAuthenticator(
      remoteKeyStorage,
      new HTTPSignature(logger),
      new Digester(logger),
      logger
    )
  })

  function makeRequest (signedHeaders, signingString, parameters, requestDate = date) {
    const signature = signCavage(
      privateKey,
      signingString,
      `keyId="${keyId}",algorithm="hs2019",headers="${signedHeaders}",${parameters}`
    )
    const headers = { host, signature }
    if (requestDate !== null) {
      headers.date = requestDate
    }
    return {
      method: 'GET',
      originalUrl: path,
      headers,
      rawHeaders: Object.entries(headers).flat(),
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

  async function assertAuthentication (t, req, expectedStatus = null) {
    t.mock.method(Date, 'now', () => now * 1000)
    const next = t.mock.fn()
    await authenticator.authenticate(req, makeResponse(), next)
    assert.strictEqual(next.mock.callCount(), 1)
    const [err] = next.mock.calls[0].arguments
    if (expectedStatus === null) {
      assert.ifError(err)
      assert.strictEqual(req.auth.subject, owner)
    } else {
      assert.ok(err, 'expected authentication to fail')
      assert.strictEqual(err.status, expectedStatus)
      assert.strictEqual(req.auth?.subject, undefined)
    }
  }

  for (const { label, created, expires, status } of [
    { label: 'accepts fresh created and future expires', created: now - 1, expires: now + 60 },
    { label: 'accepts created at the five-minute freshness boundary', created: now - 300, expires: now + 60 },
    { label: 'rejects stale created despite a fresh Date', created: now - 301, expires: now + 60, status: 401 },
    { label: 'rejects created beyond the future clock-skew window', created: now + 301, expires: now + 600, status: 401 },
    { label: 'rejects expired signatures despite fresh created and Date', created: now - 1, expires: now - 1, status: 401 },
    { label: 'accepts expires at the current time', created: now - 1, expires: now },
    { label: 'accepts expires more than five minutes in the future', created: now - 1, expires: now + 3600 }
  ]) {
    it(label, async (t) => {
      const req = makeRequest(
        '(request-target) host (created) (expires)',
        `${target}\n(created): ${created}\n(expires): ${expires}`,
        `created=${created},expires=${expires}`
      )
      await assertAuthentication(t, req, status ?? null)
    })
  }

  it('accepts signed created without a Date header or expires', async (t) => {
    const req = makeRequest(
      '(request-target) host (created)',
      `${target}\n(created): ${now}`,
      `created=${now}`,
      null
    )
    await assertAuthentication(t, req)
  })

  it('accepts a signed Date and expires without created', async (t) => {
    const req = makeRequest(
      '(request-target) host date (expires)',
      `${target}\ndate: ${date}\n(expires): ${now + 60}`,
      `expires=${now + 60}`
    )
    await assertAuthentication(t, req)
  })

  it('rejects an unsigned created parameter as a substitute for Date', async (t) => {
    const req = makeRequest(
      '(request-target) host',
      target,
      `created=${now}`,
      null
    )
    await assertAuthentication(t, req, 401)
  })

  it('rejects expires alone as a substitute for Date or signed created', async (t) => {
    const req = makeRequest(
      '(request-target) host (expires)',
      `${target}\n(expires): ${now + 60}`,
      `expires=${now + 60}`,
      null
    )
    await assertAuthentication(t, req, 401)
  })
})
