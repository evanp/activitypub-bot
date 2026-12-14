import { describe, before, after, it } from 'node:test'
import assert from 'node:assert'
import { createPublicKey, KeyObject } from 'node:crypto'
import { readFileSync } from 'node:fs'

import Logger from 'pino'
import nock from 'nock'
import { nockSetup, nockFormat, getPublicKey, nockKeyRotate } from '@evanp/activitypub-nock'

import { RemoteKeyStorage } from '../lib/storage/remotekeystorage.js'
import { KeyStorage } from '../lib/storage/keystorage.js'
import { UrlFormatter } from '../lib/urlformatter.js'
import { ActivityPubClient } from '../lib/activitypubclient.js'
import { DomainBlocker } from '../lib/domainblocker.js'
import { SafeFetcher } from '../lib/safefetcher.js'
import { HTTPSignature } from '../lib/httpsignature.js'
import { Digester } from '../lib/digester.js'
import { RequestThrottler } from '../lib/requestthrottler.js'
import { RemoteObjectCache } from '../lib/storage/remoteobjectcache.js'
import { SignaturePolicyStorage } from '../lib/storage/signaturepolicystorage.js'

import { createMigratedTestConnection, cleanupTestData } from './utils/db.js'

const LOCAL_HOST = 'local.remotekeystorage.test'
const REMOTE_HOST = 'remote.remotekeystorage.test'
const REMOTE_USER_1 = 'remotekeystoragetest1'
const REMOTE_USER_2 = 'remotekeystoragetest2'
const REMOTE_USER_3 = 'remotekeystoragetest3'
const MISMATCH_HOST = 'mismatch.remotekeystorage.test'
const MISMATCH_USER = 'remotekeystoragemismatch1'
const NOSEC_HOST = 'nosec.remotekeystorage.test'
const NOSEC_USER = 'remotekeystoragenosec1'
const DUPLICATE_KEY_HOST = 'duplicatekey.remotekeystorage.test'
const DUPLICATE_KEY_USER = 'remotekeystoragedupkey1'
const MISMATCH_ID_HOST = 'mismatchid.remotekeystorage.test'
const MISMATCH_ID_USER = 'remotekeystoragemismatchid1'
const UNSIGNED_OWNER_HOST = 'unsigned-owner.remotekeystorage.test'
const UNSIGNED_OWNER_USER = 'remotekeystorageunsignedowner1'
const THREADS_HOST = 'threads.net'
const THREADS_USER = 'keyowner'
const MALFORMED_PUBLIC_KEY_PEM = '-----BEGIN PUBLIC KEY-----\ninvalid\n-----END PUBLIC KEY-----\n'
const KEY_FIXTURES = [
  ['rsa', 'rsa'],
  ['ed25519', 'ed25519'],
  ['p256', 'ec', 'prime256v1'],
  ['p384', 'ec', 'secp384r1']
].map(([algorithm, asymmetricKeyType, namedCurve]) => [
  algorithm,
  {
    ...JSON.parse(readFileSync(new URL(`./fixtures/${algorithm}-multikey.json`, import.meta.url))),
    asymmetricKeyType,
    namedCurve
  }
])

function assertPublicKey (result, actorId, publicKeyPem) {
  assert.ok(result)
  assert.strictEqual(result.actorId, actorId)
  assert.ok(result.publicKey instanceof KeyObject)
  assert.strictEqual(result.publicKey.type, 'public')
  assert.ok(result.publicKey.equals(createPublicKey(publicKeyPem)))
}

describe('RemoteKeyStorage', async () => {
  const origin = `https://${LOCAL_HOST}`
  let connection = null
  let remoteKeyStorage = null
  let client = null
  let logger = null
  let throttler

  before(async () => {
    logger = Logger({
      level: 'silent'
    })
    connection = await createMigratedTestConnection()
    await cleanupTestData(connection, {
      localDomain: LOCAL_HOST,
      remoteDomains: [REMOTE_HOST, MISMATCH_HOST, NOSEC_HOST, DUPLICATE_KEY_HOST, MISMATCH_ID_HOST, UNSIGNED_OWNER_HOST, THREADS_HOST]
    })
    const keyStorage = new KeyStorage(connection, logger)
    const formatter = new UrlFormatter(origin)
    const digester = new Digester(logger)
    const signer = new HTTPSignature(logger)
    throttler = new RequestThrottler(connection, logger)
    const remoteObjectCache = new RemoteObjectCache(connection, logger)
    const policyStorage = new SignaturePolicyStorage(connection, logger)
    client = new ActivityPubClient(keyStorage, formatter, signer, digester, logger, throttler, remoteObjectCache, policyStorage, new SafeFetcher(new DomainBlocker(null, connection, logger), { allowPrivate: true }), new DomainBlocker(null, connection, logger))
    nockSetup(REMOTE_HOST)
  })

  after(async () => {
    await cleanupTestData(connection, {
      localDomain: LOCAL_HOST,
      remoteDomains: [REMOTE_HOST, MISMATCH_HOST, NOSEC_HOST, DUPLICATE_KEY_HOST, MISMATCH_ID_HOST, UNSIGNED_OWNER_HOST, THREADS_HOST]
    })
    await connection.close()
  })

  it('can initialize', async () => {
    remoteKeyStorage = new RemoteKeyStorage(client, connection, logger)
    assert.ok(remoteKeyStorage)
    assert.ok(true)
  })

  describe('key discovery and confirmation', () => {
    const confirmationLinks = [
      ['none', 'not in authentication or publicKey'],
      ['authentication-embedded', 'embedded in authentication'],
      ['authentication-url', 'referenced by URL in authentication'],
      ['public-key', 'in publicKey']
    ]

    for (const [algorithm, fixture] of KEY_FIXTURES) {
      for (const idType of ['fragment', 'standalone']) {
        for (const keyType of ['Multikey', 'CryptographicKey']) {
          for (const [link, description] of confirmationLinks) {
            it(`${algorithm} ${keyType} with a ${idType} key ID ${description}`, async t => {
              const actorPath = `/actors/key-confirmation-${algorithm}-${idType}-${keyType.toLowerCase()}-${link}`
              const actorId = `https://${REMOTE_HOST}${actorPath}`
              const keyPath = idType === 'fragment' ? actorPath : `${actorPath}/keys/main`
              const keyId = idType === 'fragment' ? `${actorId}#main-key` : `https://${REMOTE_HOST}${keyPath}`
              const otherKeyId = `${actorId}#other-key`
              const context = [
                'https://www.w3.org/ns/activitystreams',
                'https://w3id.org/security/v1',
                'https://www.w3.org/ns/cid/v1'
              ]
              const key = {
                id: keyId,
                type: keyType,
                ...(keyType === 'Multikey'
                  ? { controller: actorId, publicKeyMultibase: fixture.publicKeyMultibase }
                  : { owner: actorId, publicKeyPem: fixture.publicKeyPem })
              }
              const actor = {
                '@context': context,
                id: actorId,
                type: 'Person',
                verificationMethod: [key],
                authentication: [otherKeyId],
                publicKey: otherKeyId
              }
              if (link === 'authentication-embedded') {
                actor.authentication.push(key)
              } else if (link === 'authentication-url') {
                actor.authentication.push(keyId)
              } else if (link === 'public-key') {
                actor.publicKey = key
              }
              const responseHeaders = {
                'Content-Type': 'application/activity+json',
                'Cache-Control': 'no-store'
              }
              const scope = nock(`https://${REMOTE_HOST}`)
                .get(keyPath)
                .reply(200, idType === 'fragment' ? actor : { '@context': context, ...key }, responseHeaders)
                .get(actorPath)
                .reply(200, actor, responseHeaders)
              const getActor = t.mock.method(client, 'get', client.get.bind(client))
              const storage = new RemoteKeyStorage(client, connection, logger)

              const result = await storage.getPublicKey(keyId)

              if (link === 'none') {
                assert.strictEqual(result, null)
                const [rows] = await connection.query(
                  'SELECT id FROM new_remotekeys WHERE id = ?',
                  { replacements: [keyId] }
                )
                assert.deepStrictEqual(rows, [])
              } else {
                assertPublicKey(result, actorId, fixture.publicKeyPem)
                assert.strictEqual(result.publicKey.asymmetricKeyType, fixture.asymmetricKeyType)
                if (fixture.namedCurve) {
                  assert.strictEqual(result.publicKey.asymmetricKeyDetails.namedCurve, fixture.namedCurve)
                }

                const cached = await storage.getPublicKey(keyId)

                assertPublicKey(cached, actorId, fixture.publicKeyPem)
                assert.strictEqual(cached.publicKey.asymmetricKeyType, fixture.asymmetricKeyType)
                if (fixture.namedCurve) {
                  assert.strictEqual(cached.publicKey.asymmetricKeyDetails.namedCurve, fixture.namedCurve)
                }
              }
              assert.deepStrictEqual(getActor.mock.calls.map(call => call.arguments), [[actorId]])
              assert.ok(scope.isDone())
            })
          }
        }
      }
    }
  })

  it('can get a remote public key', async () => {
    const username = REMOTE_USER_1
    const domain = REMOTE_HOST
    const id = nockFormat({ username, key: true, domain })
    const publicKey = await getPublicKey(username, domain)
    const remote = await remoteKeyStorage.getPublicKey(id)
    assertPublicKey(remote, `https://${domain}/user/${username}`, publicKey)
  })

  it('can get the same remote public key twice', async t => {
    const username = REMOTE_USER_2
    const domain = REMOTE_HOST
    const id = nockFormat({ username, key: true, domain })
    const publicKey = await getPublicKey(username, domain)
    const getKey = t.mock.method(client, 'getKey', client.getKey.bind(client))
    const remote = await remoteKeyStorage.getPublicKey(id)
    const cached = await remoteKeyStorage.getPublicKey(id)
    const actorId = `https://${domain}/user/${username}`

    assertPublicKey(remote, actorId, publicKey)
    assertPublicKey(cached, actorId, publicKey)
    assert.strictEqual(getKey.mock.callCount(), 1)
  })

  it('can get the right public key after key rotation', async () => {
    const username = REMOTE_USER_3
    const domain = REMOTE_HOST
    const id = nockFormat({ username, key: true, domain })
    const publicKey = await getPublicKey(username, domain)
    const remote = await remoteKeyStorage.getPublicKey(id)
    const actorId = `https://${domain}/user/${username}`
    assertPublicKey(remote, actorId, publicKey)
    await nockKeyRotate(username, domain)
    const publicKey2 = await getPublicKey(username, domain)
    const remote2 = await remoteKeyStorage.getPublicKey(id, false)
    assertPublicKey(remote2, actorId, publicKey2)
  })

  it('returns null for malformed remote PEM without caching it', async t => {
    const actorId = `https://${REMOTE_HOST}/actors/malformed-remote-pem`
    const keyPath = '/actors/malformed-remote-pem/publickey'
    const keyId = `https://${REMOTE_HOST}${keyPath}`
    const scope = nock(`https://${REMOTE_HOST}`)
      .get(keyPath)
      .reply(200, {
        '@context': [
          'https://www.w3.org/ns/activitystreams',
          'https://w3id.org/security/v1'
        ],
        id: keyId,
        type: 'CryptographicKey',
        owner: actorId,
        publicKeyPem: MALFORMED_PUBLIC_KEY_PEM
      }, { 'Content-Type': 'application/activity+json' })
    const getActor = t.mock.method(client, 'get', client.get.bind(client))

    const result = await remoteKeyStorage.getPublicKey(keyId)

    assert.strictEqual(result, null)
    assert.ok(scope.isDone())
    assert.strictEqual(getActor.mock.callCount(), 0)
    const [rows] = await connection.query(
      'SELECT id FROM new_remotekeys WHERE id = ?',
      { replacements: [keyId] }
    )
    assert.deepStrictEqual(rows, [])
  })

  it('replaces malformed cached PEM with a valid remote key and reuses it', async t => {
    const actorPath = '/actors/malformed-cached-pem'
    const actorId = `https://${REMOTE_HOST}${actorPath}`
    const keyPath = `${actorPath}/publickey`
    const keyId = `https://${REMOTE_HOST}${keyPath}`
    const publicKeyPem = await getPublicKey(REMOTE_USER_1, REMOTE_HOST)
    const context = [
      'https://www.w3.org/ns/activitystreams',
      'https://w3id.org/security/v1'
    ]
    const responseHeaders = { 'Content-Type': 'application/activity+json' }

    await connection.query(
      'INSERT INTO new_remotekeys (id, owner, publicKeyPem) VALUES (?, ?, ?)',
      { replacements: [keyId, actorId, MALFORMED_PUBLIC_KEY_PEM] }
    )
    const scope = nock(`https://${REMOTE_HOST}`)
      .get(keyPath)
      .reply(200, {
        '@context': context,
        id: keyId,
        type: 'CryptographicKey',
        owner: actorId,
        publicKeyPem
      }, responseHeaders)
      .get(actorPath)
      .reply(200, {
        '@context': context,
        id: actorId,
        type: 'Person',
        publicKey: keyId
      }, responseHeaders)
    const getKey = t.mock.method(client, 'getKey', client.getKey.bind(client))
    const getActor = t.mock.method(client, 'get', client.get.bind(client))

    const remote = await remoteKeyStorage.getPublicKey(keyId)

    assertPublicKey(remote, actorId, publicKeyPem)
    assert.ok(scope.isDone())
    const [rows] = await connection.query(
      'SELECT publicKeyPem AS publickeypem FROM new_remotekeys WHERE id = ?',
      { replacements: [keyId] }
    )
    assert.strictEqual(rows.length, 1)
    assert.ok(createPublicKey(rows[0].publickeypem).equals(remote.publicKey))

    const cached = await remoteKeyStorage.getPublicKey(keyId)

    assertPublicKey(cached, actorId, publicKeyPem)
    assert.strictEqual(getKey.mock.callCount(), 1)
    assert.strictEqual(getActor.mock.callCount(), 1)
  })

  it('verifies the key owner actor with an unauthenticated request first', async () => {
    const domain = UNSIGNED_OWNER_HOST
    const username = UNSIGNED_OWNER_USER
    const actorId = `https://${domain}/user/${username}`
    const keyId = `${actorId}/publickey`
    const publicKeyPem = await getPublicKey(REMOTE_USER_1, REMOTE_HOST)
    const publicKey = {
      id: keyId,
      type: 'CryptographicKey',
      owner: actorId,
      publicKeyPem
    }
    const actor = {
      '@context': [
        'https://www.w3.org/ns/activitystreams',
        'https://w3id.org/security/v1'
      ],
      id: actorId,
      type: 'Person',
      publicKey
    }
    const requests = []
    const responseHeaders = { 'Content-Type': 'application/activity+json' }

    const scope = nock(`https://${domain}`)
      .get(`/user/${username}/publickey`)
      .reply(200, JSON.stringify({
        '@context': actor['@context'],
        ...publicKey
      }), responseHeaders)
      .get(`/user/${username}`)
      .reply(function (request) {
        requests.push(Object.fromEntries(request.headers))
        return [200, JSON.stringify(actor), responseHeaders]
      })

    const remote = await remoteKeyStorage.getPublicKey(keyId)

    assert.ok(scope.isDone())
    assertPublicKey(remote, actorId, publicKeyPem)
    assert.strictEqual(requests.length, 1)
    assert.strictEqual(requests[0].signature, undefined, 'owner verification must try an unsigned request first')
    assert.strictEqual(requests[0]['signature-input'], undefined)
  })

  it('fetches and confirms a Threads key with instance-signed draft-cavage-12 requests', async (t) => {
    nock.disableNetConnect()
    t.after(() => nock.enableNetConnect())
    const actorId = `https://${THREADS_HOST}/ap/users/${THREADS_USER}`
    const keyId = `${actorId}/main-key`
    const publicKeyPem = await getPublicKey(REMOTE_USER_1, REMOTE_HOST)
    const actor = {
      '@context': [
        'https://www.w3.org/ns/activitystreams',
        'https://w3id.org/security/v1'
      ],
      id: actorId,
      type: 'Person',
      publicKey: {
        id: keyId,
        type: 'CryptographicKey',
        owner: actorId,
        publicKeyPem
      }
    }
    const keyRequests = []
    const ownerRequests = []
    const responseHeaders = { 'Content-Type': 'application/activity+json' }
    const instanceKeyId = `${origin}/user/${LOCAL_HOST}#main-key`

    function respond (requests) {
      return function (request) {
        const headers = Object.fromEntries(request.headers)
        requests.push(headers)
        if (!headers.signature?.startsWith('keyId=') || headers['signature-input']) {
          return [500, 'draft-cavage-12 signature required']
        }
        return [200, JSON.stringify(actor), responseHeaders]
      }
    }

    const scope = nock(`https://${THREADS_HOST}`)
      .get(`/ap/users/${THREADS_USER}/main-key`)
      .reply(respond(keyRequests))
      .get(`/ap/users/${THREADS_USER}`)
      .reply(respond(ownerRequests))

    const remote = await remoteKeyStorage.getPublicKey(keyId)

    assert.ok(remote, 'Threads key retrieval and owner confirmation must use signed requests')
    assertPublicKey(remote, actorId, publicKeyPem)
    assert.ok(scope.isDone())
    for (const requests of [keyRequests, ownerRequests]) {
      assert.strictEqual(requests.length, 1)
      assert.ok(requests[0].signature.startsWith(`keyId="${instanceKeyId}"`))
      assert.ok(requests[0].signature.includes('algorithm="rsa-sha256"'))
      assert.strictEqual(requests[0]['signature-input'], undefined)
    }

    const cached = await remoteKeyStorage.getPublicKey(keyId)

    assertPublicKey(cached, actorId, publicKeyPem)
    assert.strictEqual(keyRequests.length, 1)
    assert.strictEqual(ownerRequests.length, 1)
  })

  it('returns null when owner actor publicKey does not match key id', async () => {
    const domain = MISMATCH_HOST
    const username = MISMATCH_USER
    const keyId = `https://${domain}/user/${username}/publickey`
    const actorId = `https://${domain}/user/${username}`
    const otherKeyId = `https://${domain}/user/${username}/otherkey`
    const publicKeyPem = await getPublicKey(REMOTE_USER_1, REMOTE_HOST)

    nock(`https://${domain}`)
      .get(`/user/${username}/publickey`)
      .reply(200, JSON.stringify({
        '@context': [
          'https://www.w3.org/ns/activitystreams',
          'https://w3id.org/security/v1'
        ],
        id: keyId,
        type: 'CryptographicKey',
        owner: actorId,
        publicKeyPem
      }), { 'Content-Type': 'application/activity+json' })
      .get(`/user/${username}`)
      .reply(200, JSON.stringify({
        '@context': [
          'https://www.w3.org/ns/activitystreams',
          'https://w3id.org/security/v1'
        ],
        id: actorId,
        type: 'Person',
        publicKey: {
          id: otherKeyId,
          type: 'CryptographicKey',
          owner: actorId,
          publicKeyPem
        }
      }), { 'Content-Type': 'application/activity+json' })

    const result = await remoteKeyStorage.getPublicKey(keyId)
    assert.equal(result, null)
  })

  it('can get a remote public key when actor omits security context', async () => {
    const domain = NOSEC_HOST
    const username = NOSEC_USER
    const keyId = `https://${domain}/user/${username}/publickey`
    const actorId = `https://${domain}/user/${username}`
    const publicKeyPem = await getPublicKey(REMOTE_USER_1, REMOTE_HOST)

    nock(`https://${domain}`)
      .get(`/user/${username}/publickey`)
      .reply(200, JSON.stringify({
        '@context': 'https://www.w3.org/ns/activitystreams',
        id: keyId,
        type: 'CryptographicKey',
        owner: actorId,
        publicKeyPem
      }), { 'Content-Type': 'application/activity+json' })
      .get(`/user/${username}`)
      .reply(200, JSON.stringify({
        '@context': 'https://www.w3.org/ns/activitystreams',
        id: actorId,
        type: 'Person',
        publicKey: {
          id: keyId,
          type: 'CryptographicKey',
          owner: actorId,
          publicKeyPem
        }
      }), { 'Content-Type': 'application/activity+json' })

    const remote = await remoteKeyStorage.getPublicKey(keyId)
    assertPublicKey(remote, actorId, publicKeyPem)
  })

  it('can confirm a publicKey URL when the actor omits the security context', async () => {
    const actorPath = '/actors/contextless-public-key-url'
    const actorId = `https://${NOSEC_HOST}${actorPath}`
    const keyPath = `${actorPath}/keys/main`
    const keyId = `https://${NOSEC_HOST}${keyPath}`
    const publicKeyPem = await getPublicKey(REMOTE_USER_1, REMOTE_HOST)
    const responseHeaders = { 'Content-Type': 'application/activity+json' }
    const scope = nock(`https://${NOSEC_HOST}`)
      .get(keyPath)
      .reply(200, {
        '@context': [
          'https://www.w3.org/ns/activitystreams',
          'https://w3id.org/security/v1'
        ],
        id: keyId,
        type: 'CryptographicKey',
        owner: actorId,
        publicKeyPem
      }, responseHeaders)
      .get(actorPath)
      .reply(200, {
        '@context': 'https://www.w3.org/ns/activitystreams',
        id: actorId,
        type: 'Person',
        publicKey: keyId
      }, responseHeaders)
    const storage = new RemoteKeyStorage(client, connection, logger)

    const result = await storage.getPublicKey(keyId)

    assert.ok(scope.isDone())
    assertPublicKey(result, actorId, publicKeyPem)
  })

  it('can get a public key when actor has duplicate key ID in publicKey and assertionMethod', async () => {
    const domain = DUPLICATE_KEY_HOST
    const username = DUPLICATE_KEY_USER
    const actorId = `https://${domain}/user/${username}`
    const keyId = `${actorId}#main-key`
    const publicKeyPem = await getPublicKey(REMOTE_USER_1, REMOTE_HOST)

    const actorJson = {
      '@context': [
        'https://www.w3.org/ns/activitystreams',
        'https://w3id.org/security/v1',
        {
          assertionMethod: {
            '@id': 'https://w3id.org/security#assertionMethod',
            '@type': '@id',
            '@container': '@set'
          },
          Multikey: 'https://w3id.org/security#Multikey',
          controller: {
            '@id': 'https://w3id.org/security#controller',
            '@type': '@id'
          },
          publicKeyMultibase: 'https://w3id.org/security#publicKeyMultibase'
        }
      ],
      id: actorId,
      type: 'Person',
      assertionMethod: [
        {
          id: keyId,
          type: 'Multikey',
          controller: actorId,
          publicKeyMultibase: 'z6MkhaXgBZDvotDkL5257faiztiGiC2QtKLGpbnnEGta2doK'
        }
      ],
      publicKey: {
        id: keyId,
        type: 'CryptographicKey',
        owner: actorId,
        publicKeyPem
      }
    }

    nock(`https://${domain}`)
      .get(`/user/${username}`)
      .twice()
      .reply(200, JSON.stringify(actorJson), { 'Content-Type': 'application/activity+json' })

    const remote = await remoteKeyStorage.getPublicKey(keyId)
    assertPublicKey(remote, actorId, publicKeyPem)
  })

  it('can get a remote public key when fetched URL does not match returned id', async () => {
    const domain = MISMATCH_ID_HOST
    const username = MISMATCH_ID_USER
    const actorId = `https://${domain}/users/${username}`
    const keyId = `${actorId}/main-key`
    const publicKeyPem = await getPublicKey(REMOTE_USER_1, REMOTE_HOST)

    const actorJson = {
      '@context': [
        'https://www.w3.org/ns/activitystreams',
        'https://w3id.org/security/v1'
      ],
      id: actorId,
      type: 'Person',
      publicKey: {
        id: keyId,
        type: 'CryptographicKey',
        owner: actorId,
        publicKeyPem
      }
    }

    nock(`https://${domain}`)
      .get(`/users/${username}/main-key`)
      .reply(200, JSON.stringify(actorJson), { 'Content-Type': 'application/activity+json' })
      .get(`/users/${username}`)
      .reply(200, JSON.stringify(actorJson), { 'Content-Type': 'application/activity+json' })

    const remote = await remoteKeyStorage.getPublicKey(keyId)
    assertPublicKey(remote, actorId, publicKeyPem)
  })

  it('returns null when the key URL fetch fails with 410 Gone', async () => {
    const domain = 'gone.remotekeystorage.test'
    const username = 'remotekeystoragegone1'
    const keyId = `https://${domain}/user/${username}/publickey`

    nock(`https://${domain}`)
      .persist()
      .get(`/user/${username}/publickey`)
      .reply(410, JSON.stringify({ error: 'Gone' }), { 'Content-Type': 'application/json' })

    const result = await remoteKeyStorage.getPublicKey(keyId)
    assert.equal(result, null)
  })
})
