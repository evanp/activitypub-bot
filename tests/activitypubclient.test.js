import { describe, before, after, it, beforeEach } from 'node:test'
import assert from 'node:assert'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

import nock from 'nock'
import Logger from 'pino'
import {
  nockSetup,
  getRequestHeaders,
  resetRequestHeaders,
  addToCollection,
  nockFormat,
  getBody,
  getPublicKey,
  makeObject
} from '@evanp/activitypub-nock'

import { KeyStorage } from '../lib/storage/keystorage.js'
import { UrlFormatter } from '../lib/urlformatter.js'
import { ActivityPubClient } from '../lib/activitypubclient.js'
import { DomainBlocker } from '../lib/domainblocker.js'
import as2 from '../lib/activitystreams.js'
import { HTTPSignature } from '../lib/httpsignature.js'
import { Digester } from '../lib/digester.js'
import { RequestThrottler } from '../lib/requestthrottler.js'
import { RemoteObjectCache } from '../lib/storage/remoteobjectcache.js'
import { SafeFetcher } from '../lib/safefetcher.js'
import { SignaturePolicyStorage } from '../lib/storage/signaturepolicystorage.js'

import { createMigratedTestConnection, cleanupTestData } from './utils/db.js'
import { assertRfc9421Signature, assertRfc9421SignatureInput } from './utils/rfc9421-assertions.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const BASIC_BLOCKLIST = resolve(__dirname, 'fixtures', 'blocklist-basic.csv')

function escapeRegex (str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const EPSILON = 100

describe('ActivityPubClient', async () => {
  const LOCAL_HOST = 'local.activitypubclient.test'
  const REMOTE_HOST = 'social.activitypubclient.test'
  const BLOCKED_HOST = 'blocked-one.test'
  const LIMITED_HOST = 'limited.activitypubclient.test'
  const RFC9421_HOST = 'rfc9421.activitypubclient.test'
  const RFC9421_QUERY_HOST = 'signature-query.activitypubclient.example'
  const DOUBLE_KNOCK_HOST = 'doubleknock.activitypubclient.test'
  const CACHED_DRAFT_HOST = 'cacheddraft.activitypubclient.test'
  const EXPIRED_DRAFT_HOST = 'expireddraft.activitypubclient.test'
  const NO_FALLBACK_HOST = 'nofallback.activitypubclient.test'
  const RFC9421_POST_HOST = 'rfc9421-post.activitypubclient.test'
  const DOUBLE_KNOCK_POST_HOST = 'doubleknock-post.activitypubclient.test'
  const PIXELFED_HOSTS = new Map([
    ['2.0', 'pixelfed-2-0.activitypubclient.example'],
    ['2.1', 'pixelfed-2-1.activitypubclient.example'],
    ['2.2', 'pixelfed-2-2.activitypubclient.example']
  ])
  const CACHED_DRAFT_POST_HOST = 'cacheddraft-post.activitypubclient.test'
  const EXPIRED_DRAFT_POST_HOST = 'expireddraft-post.activitypubclient.test'
  const NO_FALLBACK_POST_HOST = 'nofallback-post.activitypubclient.test'
  const RFC9421_NO_CACHE_HOST = 'rfc9421-nocache.activitypubclient.test'
  const RFC9421_NO_CACHE_POST_HOST = 'rfc9421-nocache-post.activitypubclient.test'
  const BAD_REQUEST_HOST = 'bad-request.activitypubclient.test'
  const BAD_REQUEST_POST_HOST = 'bad-request-post.activitypubclient.test'
  const LEGACY_RFC9421_HOST = 'legacy-rfc9421.activitypubclient.test'
  const LEGACY_RFC9421_POST_HOST = 'legacy-rfc9421-post.activitypubclient.test'
  const FALLBACK_BODY_POST_HOST = 'fallback-body-post.activitypubclient.test'
  const AUTH_404_HOST = 'auth-404.activitypubclient.test'
  const AUTH_410_HOST = 'auth-410.activitypubclient.test'
  const UNSIGNED_410_HOST = 'unsigned-410.activitypubclient.test'
  const UNSIGNED_500_KEY_HOST = 'unsigned-500-key.activitypubclient.example'
  const UNSIGNED_500_GET_HOST = 'unsigned-500-get.activitypubclient.example'
  const THREADS_HOST = 'threads.net'
  const LOCAL_ORIGIN = `https://${LOCAL_HOST}`
  const LOCAL_SIGNING_USER = 'activitypubclienttestfoobot'
  const REMOTE_PROFILE_USER = 'activitypubclientevan'
  const REMOTE_COLLECTION_USER = 'activitypubclientremote1'
  const REMOTE_RELAY_USER = 'activitypubclientrelay'
  const LIMITED_USER_1 = 'activitypubclienttestlimit1'
  const LIMITED_USER_2 = 'activitypubclienttestlimit2'
  const REMOTE_COLLECTION = 1
  const REMOTE_ORDERED_COLLECTION = 2
  const REMOTE_PAGED_COLLECTION = 3
  const REMOTE_PAGED_ORDERED_COLLECTION = 4
  const MAX_ITEMS = 10
  const TEST_USERNAMES = [LOCAL_SIGNING_USER]
  const REMOTE_NOTE_1 = `https://${REMOTE_HOST}/user/${REMOTE_PROFILE_USER}/note/1`
  const REMOTE_PUBLIC_KEY = `https://${REMOTE_HOST}/user/${REMOTE_PROFILE_USER}/publickey`
  const REMOTE_INBOX = `https://${REMOTE_HOST}/user/${REMOTE_PROFILE_USER}/inbox`
  const DRAFT_SIGNATURE_GET_WITH_USER_RE = new RegExp(
    `^keyId="https://${escapeRegex(LOCAL_HOST)}/user/${escapeRegex(LOCAL_SIGNING_USER)}#main-key",headers="\\(request-target\\) host date user-agent accept",signature=".*",algorithm="rsa-sha256"$`
  )
  const DRAFT_SIGNATURE_GET_WITHOUT_USER_RE = new RegExp(
    `^keyId="https://${escapeRegex(LOCAL_HOST)}/user/${escapeRegex(LOCAL_HOST)}#main-key",headers="\\(request-target\\) host date user-agent accept",signature=".*",algorithm="rsa-sha256"$`
  )
  const SIGNATURE_POST_RE = new RegExp(
    `^keyId="https://${escapeRegex(LOCAL_HOST)}/user/${escapeRegex(LOCAL_SIGNING_USER)}#main-key",headers="\\(request-target\\) host date user-agent content-type digest",signature=".*",algorithm="rsa-sha256"$`
  )
  const MESSAGE_SIGNATURE_RE = /^sig1=:[0-9A-Za-z+/=]+:$/
  const GET_COMPONENTS = ['@method', '@target-uri', 'accept', 'date', 'user-agent']
  const POST_COMPONENTS = ['@method', '@target-uri', 'date', 'user-agent', 'content-type', 'content-digest']

  function nockFormatPlus (params) {
    return nockFormat(params.domain ? params : { domain: REMOTE_HOST, ...params })
  }

  function assertRfc9421GetHeaders (headers, username = LOCAL_SIGNING_USER) {
    assert.ok(headers)
    assert.ok(headers.signature)
    assert.match(headers.signature, MESSAGE_SIGNATURE_RE)
    assertRfc9421SignatureInput(
      headers['signature-input'],
      `${LOCAL_ORIGIN}/user/${username}#main-key`,
      GET_COMPONENTS
    )
  }

  function assertDraftCavageGetHeaders (headers, username = LOCAL_SIGNING_USER) {
    assert.ok(headers)
    assert.ok(headers.signature)
    assert.match(
      headers.signature,
      username === LOCAL_SIGNING_USER
        ? DRAFT_SIGNATURE_GET_WITH_USER_RE
        : DRAFT_SIGNATURE_GET_WITHOUT_USER_RE
    )
    assert.equal(headers['signature-input'], undefined)
  }

  function assertRfc9421PostHeaders (headers, username = LOCAL_SIGNING_USER) {
    assert.ok(headers)
    assert.ok(headers.signature)
    assert.match(headers.signature, MESSAGE_SIGNATURE_RE)
    assertRfc9421SignatureInput(
      headers['signature-input'],
      `${LOCAL_ORIGIN}/user/${username}#main-key`,
      POST_COMPONENTS
    )
  }

  function assertDraftCavagePostHeaders (headers) {
    assert.ok(headers)
    assert.ok(headers.signature)
    assert.match(headers.signature, SIGNATURE_POST_RE)
    assert.equal(headers['signature-input'], undefined)
  }

  let connection = null
  let keyStorage = null
  let formatter = null
  let client = null
  let strictClient = null
  let signer = null
  let digester = null
  let logger = null
  let throttler = null
  let policyStorage = null
  let remoteObjectCache = null
  let safeFetcher = null
  let domainBlocker = null

  before(async () => {
    logger = new Logger({
      level: 'silent'
    })
    digester = new Digester(logger)
    signer = new HTTPSignature(logger)
    connection = await createMigratedTestConnection()
    await cleanupTestData(connection, {
      usernames: TEST_USERNAMES,
      localDomain: LOCAL_HOST,
      remoteDomains: [
        REMOTE_HOST,
        LIMITED_HOST,
        RFC9421_HOST,
        RFC9421_QUERY_HOST,
        DOUBLE_KNOCK_HOST,
        CACHED_DRAFT_HOST,
        EXPIRED_DRAFT_HOST,
        NO_FALLBACK_HOST,
        RFC9421_POST_HOST,
        DOUBLE_KNOCK_POST_HOST,
        ...PIXELFED_HOSTS.values(),
        CACHED_DRAFT_POST_HOST,
        EXPIRED_DRAFT_POST_HOST,
        NO_FALLBACK_POST_HOST,
        RFC9421_NO_CACHE_HOST,
        RFC9421_NO_CACHE_POST_HOST,
        BAD_REQUEST_HOST,
        BAD_REQUEST_POST_HOST,
        LEGACY_RFC9421_HOST,
        LEGACY_RFC9421_POST_HOST,
        FALLBACK_BODY_POST_HOST,
        AUTH_404_HOST,
        AUTH_410_HOST,
        UNSIGNED_410_HOST,
        UNSIGNED_500_KEY_HOST,
        UNSIGNED_500_GET_HOST,
        THREADS_HOST
      ]
    })
    keyStorage = new KeyStorage(connection, logger)
    formatter = new UrlFormatter(LOCAL_ORIGIN)
    throttler = new RequestThrottler(connection, logger)
    policyStorage = new SignaturePolicyStorage(connection, logger)
    remoteObjectCache = new RemoteObjectCache(connection, logger)
    safeFetcher = new SafeFetcher(new DomainBlocker(null, connection, logger), { allowPrivate: true })
    domainBlocker = new DomainBlocker(BASIC_BLOCKLIST, connection, logger)
    await domainBlocker.initialize()
    client = new ActivityPubClient(
      keyStorage,
      formatter,
      signer,
      digester,
      logger,
      throttler,
      remoteObjectCache,
      policyStorage,
      safeFetcher,
      domainBlocker
    )
    strictClient = new ActivityPubClient(
      keyStorage,
      formatter,
      signer,
      digester,
      logger,
      throttler,
      remoteObjectCache,
      policyStorage,
      new SafeFetcher(new DomainBlocker(null, connection, logger)),
      domainBlocker
    )

    nockSetup(REMOTE_HOST, logger)
    nockSetup(LIMITED_HOST, { rateLimit: true })
    for (let i = 0; i < MAX_ITEMS; i++) {
      const id = nockFormatPlus({ domain: REMOTE_HOST, username: REMOTE_COLLECTION_USER, type: 'note', num: i })
      addToCollection(REMOTE_COLLECTION_USER, REMOTE_COLLECTION, id, REMOTE_HOST)
    }
    for (let i = MAX_ITEMS; i < 2 * MAX_ITEMS; i++) {
      const id = nockFormatPlus({ domain: REMOTE_HOST, username: REMOTE_COLLECTION_USER, type: 'note', num: i })
      addToCollection(REMOTE_COLLECTION_USER, REMOTE_ORDERED_COLLECTION, id, REMOTE_HOST)
    }
    for (let i = 2 * MAX_ITEMS; i < 7 * MAX_ITEMS; i++) {
      const id = nockFormatPlus({ domain: REMOTE_HOST, username: REMOTE_COLLECTION_USER, type: 'note', num: i })
      addToCollection(REMOTE_COLLECTION_USER, REMOTE_PAGED_COLLECTION, id, REMOTE_HOST)
    }
    for (let i = 7 * MAX_ITEMS; i < 12 * MAX_ITEMS; i++) {
      const id = nockFormatPlus({ domain: REMOTE_HOST, username: REMOTE_COLLECTION_USER, type: 'note', num: i })
      addToCollection(REMOTE_COLLECTION_USER, REMOTE_PAGED_ORDERED_COLLECTION, id, REMOTE_HOST)
    }
  })

  after(async () => {
    await cleanupTestData(connection, {
      domainBlockFiles: [BASIC_BLOCKLIST],
      usernames: TEST_USERNAMES,
      localDomain: LOCAL_HOST,
      remoteDomains: [
        REMOTE_HOST,
        LIMITED_HOST,
        RFC9421_HOST,
        RFC9421_QUERY_HOST,
        DOUBLE_KNOCK_HOST,
        CACHED_DRAFT_HOST,
        EXPIRED_DRAFT_HOST,
        NO_FALLBACK_HOST,
        RFC9421_POST_HOST,
        DOUBLE_KNOCK_POST_HOST,
        ...PIXELFED_HOSTS.values(),
        CACHED_DRAFT_POST_HOST,
        EXPIRED_DRAFT_POST_HOST,
        NO_FALLBACK_POST_HOST,
        RFC9421_NO_CACHE_HOST,
        RFC9421_NO_CACHE_POST_HOST,
        BAD_REQUEST_HOST,
        BAD_REQUEST_POST_HOST,
        LEGACY_RFC9421_HOST,
        LEGACY_RFC9421_POST_HOST,
        FALLBACK_BODY_POST_HOST,
        AUTH_404_HOST,
        AUTH_410_HOST,
        UNSIGNED_410_HOST,
        UNSIGNED_500_KEY_HOST,
        UNSIGNED_500_GET_HOST,
        THREADS_HOST
      ]
    })
    await connection.close()
  })

  beforeEach(async () => {
    resetRequestHeaders()
  })

  it('can initialize', () => {
    assert.ok(client)
  })

  it('can get a remote object with a username', async () => {
    const id = REMOTE_NOTE_1
    const obj = await client.get(id, LOCAL_SIGNING_USER)
    assert.ok(obj)
    assert.equal(typeof obj, 'object')
    assert.equal(obj.id, id)
    const h = getRequestHeaders(id)
    assertRfc9421GetHeaders(h, LOCAL_SIGNING_USER)
    assertRfc9421Signature({
      headers: h,
      keyId: `${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}#main-key`,
      components: GET_COMPONENTS,
      method: 'GET',
      url: id,
      publicKey: await keyStorage.getPublicKey(LOCAL_SIGNING_USER)
    })
    assert.equal(typeof h.digest, 'undefined')
    assert.equal(typeof h.date, 'string')
    assert.match(h.date, /^\w{3}, \d{2} \w{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/)
    assert.doesNotThrow(() => {
      Date.parse(h.date)
    })
  })

  it('signs the complete target URI for a GET request with a query string', async () => {
    const path = '/user/recipient/note/1'
    const url = `https://${RFC9421_QUERY_HOST}${path}?view=compact`
    let headers
    const scope = nock(`https://${RFC9421_QUERY_HOST}`)
      .get('/.well-known/nodeinfo')
      .reply(404)
      .get(path)
      .query({ view: 'compact' })
      .reply(function (request) {
        headers = Object.fromEntries(request.headers)
        return [200, {
          '@context': 'https://www.w3.org/ns/activitystreams',
          id: url,
          type: 'Note',
          content: 'A note with a query string.'
        }, { 'Content-Type': 'application/activity+json' }]
      })

    const note = await client.get(url, LOCAL_SIGNING_USER)

    assert.equal(note.id, url)
    assert.ok(scope.isDone())
    assertRfc9421Signature({
      headers,
      keyId: `${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}#main-key`,
      components: GET_COMPONENTS,
      method: 'GET',
      url,
      publicKey: await keyStorage.getPublicKey(LOCAL_SIGNING_USER)
    })
  })

  it('gets a remote object unsigned when no username is supplied', async () => {
    const id = REMOTE_NOTE_1
    const obj = await client.get(id)
    assert.ok(obj)
    assert.equal(typeof obj, 'object')
    assert.equal(obj.id, id)
    const h = getRequestHeaders(id)
    assert.equal(h.signature, undefined)
    assert.equal(h['signature-input'], undefined)
    assert.equal(typeof h.digest, 'undefined')
    assert.equal(typeof h.date, 'string')
    assert.match(h.date, /^\w{3}, \d{2} \w{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/)
    assert.doesNotThrow(() => {
      Date.parse(h.date)
    })
  })

  it('can get a remote key without a signature', async () => {
    const id = REMOTE_PUBLIC_KEY
    const obj = await client.getKey(id)
    assert.ok(obj)
    assert.equal(typeof obj, 'object')
    assert.equal(obj.id, id)
    const h = getRequestHeaders(id)
    assert.equal(h.signature, undefined)
    assert.equal(typeof h.digest, 'undefined')
    assert.equal(typeof h.date, 'string')
    assert.match(h.date, /^\w{3}, \d{2} \w{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/)
    assert.doesNotThrow(() => {
      Date.parse(h.date)
    })
  })

  for (const property of ['authentication', 'assertionMethod']) {
    for (const multiple of [true, false]) {
      const shape = multiple ? 'an array' : 'a single object'
      it(`finds an embedded key with a fragment identifier in ${property} as ${shape}`, async () => {
        const actorPath = `/actors/${property}-${multiple ? 'multiple' : 'single'}`
        const actorId = `https://${REMOTE_HOST}${actorPath}`
        const keyId = `${actorId}#main-key`
        const publicKeyMultibase = 'zExampleMainPublicKey'
        const key = {
          id: keyId,
          type: 'Multikey',
          controller: actorId,
          publicKeyMultibase
        }
        const scope = nock(`https://${REMOTE_HOST}`)
          .get(actorPath)
          .reply(200, {
            '@context': [
              'https://www.w3.org/ns/activitystreams',
              'https://www.w3.org/ns/cid/v1'
            ],
            id: actorId,
            type: 'Person',
            [property]: multiple
              ? [{
                  id: `${actorId}#other-key`,
                  type: 'Multikey',
                  controller: actorId,
                  publicKeyMultibase: 'zExampleOtherPublicKey'
                }, key]
              : key
          }, { 'Content-Type': 'application/activity+json' })

        const obj = await client.getKey(keyId)

        assert.ok(obj)
        assert.strictEqual(obj.id, keyId)
        assert.strictEqual(obj.type, 'https://w3id.org/security#Multikey')
        assert.strictEqual(obj.get('https://w3id.org/security#controller').first.id, actorId)
        assert.strictEqual(obj.get('https://w3id.org/security#publicKeyMultibase').first, publicKeyMultibase)
        assert.ok(scope.isDone())
      })
    }
  }

  it('can deliver an activity', async () => {
    const obj = as2.follow()
      .actor(`${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}`)
      .object(`https://${REMOTE_HOST}/user/${REMOTE_PROFILE_USER}`)
      .to(`https://${REMOTE_HOST}/user/${REMOTE_PROFILE_USER}`)
      .publishedNow()
      .get()
    const inbox = REMOTE_INBOX
    await client.post(inbox, obj, LOCAL_SIGNING_USER)
    const h = getRequestHeaders(inbox)
    assertRfc9421PostHeaders(h, LOCAL_SIGNING_USER)
    assertRfc9421Signature({
      headers: h,
      keyId: `${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}#main-key`,
      components: POST_COMPONENTS,
      method: 'POST',
      url: inbox,
      publicKey: await keyStorage.getPublicKey(LOCAL_SIGNING_USER)
    })
    assert.equal(h['content-digest'], await digester.contentDigest(Buffer.from(getBody(inbox), 'utf8')))
    assert.equal(typeof h.digest, 'undefined')
    assert.ok(h['content-digest'])
    assert.match(h['content-digest'], /^sha-256=:[0-9a-zA-Z+/=]*:$/)
    assert.equal(typeof h.date, 'string')
    assert.match(h.date, /^\w{3}, \d{2} \w{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/)
    assert.doesNotThrow(() => {
      Date.parse(h.date)
    })
  })

  it('throws an error on a non-2xx response', async () => {
    const inbox = REMOTE_INBOX
    try {
      await client.get(inbox, LOCAL_SIGNING_USER)
      assert.fail('should have thrown')
    } catch (error) {
      assert.ok(error)
      assert.equal(error.status, 403)
    }
  })

  describe('Threads signature policy', () => {
    const origin = `https://${THREADS_HOST}`

    before(() => nock.disableNetConnect())
    after(() => nock.enableNetConnect())
    beforeEach(async () => {
      await connection.query('DELETE FROM signature_policy WHERE origin = ?', {
        replacements: [origin]
      })
    })

    it('uses draft-cavage-12 for the first signed GET without NodeInfo discovery', async t => {
      const url = `${origin}/ap/users/getpolicy`
      const requests = []
      const fetch = t.mock.method(safeFetcher, 'fetch', safeFetcher.fetch.bind(safeFetcher))
      const scope = nock(origin)
        .get('/ap/users/getpolicy')
        .reply(function (request) {
          requests.push(Object.fromEntries(request.headers))
          return [200, {
            '@context': 'https://www.w3.org/ns/activitystreams',
            id: url,
            type: 'Person'
          }, { 'Content-Type': 'application/activity+json' }]
        })

      assert.strictEqual(await policyStorage.get(origin), null)
      const actor = await client.get(url, LOCAL_SIGNING_USER)

      assert.strictEqual(actor.id, url)
      assert.strictEqual(requests.length, 1)
      assertDraftCavageGetHeaders(requests[0])
      assert.deepStrictEqual(fetch.mock.calls.map(call => String(call.arguments[0])), [url])
      assert.ok(scope.isDone())
    })

    it('uses draft-cavage-12 for the first POST without NodeInfo discovery', async t => {
      const actorId = `${origin}/ap/users/postpolicy`
      const inbox = `${actorId}/inbox`
      const follow = as2.follow()
        .actor(`${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}`)
        .object(actorId)
        .to(actorId)
        .publishedNow()
        .get()
      const requests = []
      const fetch = t.mock.method(safeFetcher, 'fetch', safeFetcher.fetch.bind(safeFetcher))
      const scope = nock(origin)
        .post('/ap/users/postpolicy/inbox')
        .reply(function (request) {
          requests.push(Object.fromEntries(request.headers))
          return [202, 'accepted']
        })

      assert.strictEqual(await policyStorage.get(origin), null)
      await client.post(inbox, follow, LOCAL_SIGNING_USER)

      assert.strictEqual(requests.length, 1)
      assertDraftCavagePostHeaders(requests[0])
      assert.match(requests[0].digest, /^SHA-256=[0-9a-zA-Z+/=]+$/)
      assert.strictEqual(requests[0]['content-digest'], undefined)
      assert.deepStrictEqual(fetch.mock.calls.map(call => String(call.arguments[0])), [inbox])
      assert.ok(scope.isDone())
    })

    it('fetches a key with an instance-signed draft-cavage-12 request immediately', async t => {
      const actorId = `${origin}/ap/users/keypolicy`
      const keyId = `${actorId}#main-key`
      const publicKeyPem = await getPublicKey('keypolicy', THREADS_HOST)
      const requests = []
      const fetch = t.mock.method(safeFetcher, 'fetch', safeFetcher.fetch.bind(safeFetcher))
      const scope = nock(origin)
        .get('/ap/users/keypolicy')
        .reply(function (request) {
          const headers = Object.fromEntries(request.headers)
          requests.push(headers)
          if (!headers.signature) {
            return [500, 'Internal Server Error', { 'Content-Type': 'text/plain' }]
          }
          return [200, {
            '@context': [
              'https://www.w3.org/ns/activitystreams',
              'https://w3id.org/security/v1'
            ],
            id: actorId,
            type: 'Person',
            publicKey: { id: keyId, type: 'CryptographicKey', owner: actorId, publicKeyPem }
          }, { 'Content-Type': 'application/activity+json' }]
        })

      assert.strictEqual(await policyStorage.get(origin), null)
      const key = await client.getKey(keyId)

      assert.ok(key)
      assert.strictEqual(key.id, keyId)
      assert.strictEqual(key.get('https://w3id.org/security#owner').first.id, actorId)
      assert.strictEqual(key.get('https://w3id.org/security#publicKeyPem').first, publicKeyPem)
      assert.strictEqual(requests.length, 1)
      assertDraftCavageGetHeaders(requests[0], LOCAL_HOST)
      assert.deepStrictEqual(fetch.mock.calls.map(call => String(call.arguments[0])), [actorId])
      assert.ok(scope.isDone())
    })
  })

  for (const [nodeInfoVersion, pixelfedHost] of PIXELFED_HOSTS) {
    it(`sends draft-cavage-12 on the first POST to a Pixelfed inbox using NodeInfo ${nodeInfoVersion}`, async () => {
      const origin = `https://${pixelfedHost}`
      const actorPath = '/users/photographer'
      const actorUrl = `${origin}${actorPath}`
      const inboxPath = `${actorPath}/inbox`
      const inboxUrl = `${origin}${inboxPath}`
      const requests = []

      const scope = nock(origin)
        .get('/.well-known/nodeinfo')
        .reply(200, {
          links: [{
            rel: `http://nodeinfo.diaspora.software/ns/schema/${nodeInfoVersion}`,
            href: `${origin}/nodeinfo/${nodeInfoVersion}`
          }]
        })
        .get(`/nodeinfo/${nodeInfoVersion}`)
        .reply(200, {
          version: nodeInfoVersion,
          ...(nodeInfoVersion === '2.2' ? { instance: {} } : {}),
          software: { name: 'pixelfed', version: '0.12.0' },
          protocols: ['activitypub'],
          services: { inbound: [], outbound: [] },
          openRegistrations: false,
          usage: {
            users: { total: 1, activeMonth: 1, activeHalfyear: 1 },
            localPosts: 0,
            localComments: 0
          },
          metadata: {}
        })
        .get(actorPath)
        .reply(200, {
          '@context': 'https://www.w3.org/ns/activitystreams',
          id: actorUrl,
          type: 'Person',
          preferredUsername: 'photographer',
          inbox: inboxUrl
        }, { 'Content-Type': 'application/activity+json' })
        .post(inboxPath)
        .reply(function (request) {
          requests.push(Object.fromEntries(request.headers))
          return [202, 'accepted']
        })

      assert.strictEqual(await policyStorage.get(origin), null)

      const actor = await client.get(actorUrl)
      assert.strictEqual(actor.id, actorUrl)
      assert.strictEqual(actor.inbox.first.id, inboxUrl)

      const obj = as2.follow()
        .actor(`${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}`)
        .object(actor.id)
        .to(actor.id)
        .publishedNow()
        .get()

      await client.post(actor.inbox.first.id, obj, LOCAL_SIGNING_USER)

      assert.strictEqual(requests.length, 1)
      assertDraftCavagePostHeaders(requests[0])
      assert.match(requests[0].digest, /^SHA-256=[0-9a-zA-Z+/=]+$/)
      assert.strictEqual(requests[0]['content-digest'], undefined)
      assert.ok(scope.isDone(), 'NodeInfo discovery, actor, and inbox endpoints must be requested')
    })
  }

  it('sends draft-cavage-12 if RFC 9421 fails on POST', async () => {
    const inbox = nockFormat({
      username: REMOTE_PROFILE_USER,
      collection: 'inbox',
      domain: DOUBLE_KNOCK_POST_HOST
    })
    const obj = as2.follow()
      .actor(`${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}`)
      .object(`https://${DOUBLE_KNOCK_POST_HOST}/user/${REMOTE_PROFILE_USER}`)
      .to(`https://${DOUBLE_KNOCK_POST_HOST}/user/${REMOTE_PROFILE_USER}`)
      .publishedNow()
      .get()
    const requests = []
    let requestNumber = 0

    nock(`https://${DOUBLE_KNOCK_POST_HOST}`)
      .post(`/user/${REMOTE_PROFILE_USER}/inbox`)
      .twice()
      .reply(function (request) {
        requestNumber += 1
        requests.push(Object.fromEntries(request.headers))
        return (requestNumber === 1)
          ? [403, 'forbidden']
          : [202, 'accepted']
      })

    await client.post(inbox, obj, LOCAL_SIGNING_USER)

    assert.strictEqual(requests.length, 2)
    assertRfc9421PostHeaders(requests[0], LOCAL_SIGNING_USER)
    assertDraftCavagePostHeaders(requests[1])
  })

  it('does not send RFC 9421 after an RFC 9421 failure plus draft-cavage-12 success on POST', async () => {
    const firstInbox = nockFormat({
      username: REMOTE_PROFILE_USER,
      collection: 'inbox',
      domain: CACHED_DRAFT_POST_HOST
    })
    const secondInbox = nockFormat({
      username: REMOTE_RELAY_USER,
      collection: 'inbox',
      domain: CACHED_DRAFT_POST_HOST
    })
    const firstObj = as2.follow()
      .actor(`${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}`)
      .object(`https://${CACHED_DRAFT_POST_HOST}/user/${REMOTE_PROFILE_USER}`)
      .to(`https://${CACHED_DRAFT_POST_HOST}/user/${REMOTE_PROFILE_USER}`)
      .publishedNow()
      .get()
    const secondObj = as2.follow()
      .actor(`${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}`)
      .object(`https://${CACHED_DRAFT_POST_HOST}/user/${REMOTE_RELAY_USER}`)
      .to(`https://${CACHED_DRAFT_POST_HOST}/user/${REMOTE_RELAY_USER}`)
      .publishedNow()
      .get()
    const firstRequests = []
    const secondRequests = []
    let firstRequestNumber = 0

    nock(`https://${CACHED_DRAFT_POST_HOST}`)
      .post(`/user/${REMOTE_PROFILE_USER}/inbox`)
      .twice()
      .reply(function (request) {
        firstRequestNumber += 1
        firstRequests.push(Object.fromEntries(request.headers))
        return (firstRequestNumber === 1)
          ? [403, 'forbidden']
          : [202, 'accepted']
      })
      .post(`/user/${REMOTE_RELAY_USER}/inbox`)
      .reply(function (request) {
        secondRequests.push(Object.fromEntries(request.headers))
        return [202, 'accepted']
      })

    await client.post(firstInbox, firstObj, LOCAL_SIGNING_USER)
    await client.post(secondInbox, secondObj, LOCAL_SIGNING_USER)

    assert.strictEqual(firstRequests.length, 2)
    assertRfc9421PostHeaders(firstRequests[0], LOCAL_SIGNING_USER)
    assertDraftCavagePostHeaders(firstRequests[1])
    assert.strictEqual(secondRequests.length, 1)
    assertDraftCavagePostHeaders(secondRequests[0])
  })

  it('sends RFC 9421 again after a cached draft-cavage-12 policy expires on POST', async () => {
    const firstInbox = nockFormat({
      username: REMOTE_PROFILE_USER,
      collection: 'inbox',
      domain: EXPIRED_DRAFT_POST_HOST
    })
    const secondInbox = nockFormat({
      username: REMOTE_RELAY_USER,
      collection: 'inbox',
      domain: EXPIRED_DRAFT_POST_HOST
    })
    const firstObj = as2.follow()
      .actor(`${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}`)
      .object(`https://${EXPIRED_DRAFT_POST_HOST}/user/${REMOTE_PROFILE_USER}`)
      .to(`https://${EXPIRED_DRAFT_POST_HOST}/user/${REMOTE_PROFILE_USER}`)
      .publishedNow()
      .get()
    const secondObj = as2.follow()
      .actor(`${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}`)
      .object(`https://${EXPIRED_DRAFT_POST_HOST}/user/${REMOTE_RELAY_USER}`)
      .to(`https://${EXPIRED_DRAFT_POST_HOST}/user/${REMOTE_RELAY_USER}`)
      .publishedNow()
      .get()
    const firstRequests = []
    const secondRequests = []
    let firstRequestNumber = 0
    let secondRequestNumber = 0

    nock(`https://${EXPIRED_DRAFT_POST_HOST}`)
      .post(`/user/${REMOTE_PROFILE_USER}/inbox`)
      .twice()
      .reply(function (request) {
        firstRequestNumber += 1
        firstRequests.push(Object.fromEntries(request.headers))
        return (firstRequestNumber === 1)
          ? [403, 'forbidden']
          : [202, 'accepted']
      })
      .post(`/user/${REMOTE_RELAY_USER}/inbox`)
      .twice()
      .reply(function (request) {
        secondRequestNumber += 1
        secondRequests.push(Object.fromEntries(request.headers))
        return (secondRequestNumber === 1)
          ? [403, 'forbidden']
          : [202, 'accepted']
      })

    await client.post(firstInbox, firstObj, LOCAL_SIGNING_USER)
    await connection.query(
      'UPDATE signature_policy SET expiry = ? WHERE origin = ?',
      { replacements: [new Date(Date.now() - 1000), `https://${EXPIRED_DRAFT_POST_HOST}`] }
    )

    await client.post(secondInbox, secondObj, LOCAL_SIGNING_USER)

    assert.strictEqual(firstRequests.length, 2)
    assertRfc9421PostHeaders(firstRequests[0], LOCAL_SIGNING_USER)
    assertDraftCavagePostHeaders(firstRequests[1])
    assert.strictEqual(secondRequests.length, 2)
    assertRfc9421PostHeaders(secondRequests[0], LOCAL_SIGNING_USER)
    assertDraftCavagePostHeaders(secondRequests[1])
  })

  it('does not fall back on non-auth failures on POST', async () => {
    const inbox = nockFormat({
      username: REMOTE_PROFILE_USER,
      collection: 'inbox',
      domain: NO_FALLBACK_POST_HOST
    })
    const obj = as2.follow()
      .actor(`${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}`)
      .object(`https://${NO_FALLBACK_POST_HOST}/user/${REMOTE_PROFILE_USER}`)
      .to(`https://${NO_FALLBACK_POST_HOST}/user/${REMOTE_PROFILE_USER}`)
      .publishedNow()
      .get()
    const requests = []

    nock(`https://${NO_FALLBACK_POST_HOST}`)
      .post(`/user/${REMOTE_PROFILE_USER}/inbox`)
      .reply(function (request) {
        requests.push(Object.fromEntries(request.headers))
        return [500, 'internal server error']
      })

    try {
      await client.post(inbox, obj, LOCAL_SIGNING_USER)
      assert.fail('should have thrown')
    } catch (error) {
      assert.ok(error)
      assert.equal(error.status, 500)
    }

    assert.strictEqual(requests.length, 1)
    assertRfc9421PostHeaders(requests[0], LOCAL_SIGNING_USER)
  })

  it('sends RFC 9421 signature first', async () => {
    const url = nockFormat({
      username: REMOTE_PROFILE_USER,
      type: 'note',
      num: 101,
      domain: RFC9421_HOST
    })
    const note = await makeObject(REMOTE_PROFILE_USER, 'note', 101, RFC9421_HOST)
    const noteText = await note.write({ useOriginalContext: true })
    const requests = []

    nock(`https://${RFC9421_HOST}`)
      .get('/user/activitypubclientevan/note/101')
      .reply(function (request) {
        requests.push(Object.fromEntries(request.headers))
        return [200, noteText, { 'Content-Type': 'application/activity+json' }]
      })

    const obj = await client.get(url, LOCAL_SIGNING_USER)
    assert.ok(obj)

    assert.strictEqual(requests.length, 1)
    assertRfc9421GetHeaders(requests[0], LOCAL_SIGNING_USER)
  })

  it('sends draft-cavage-12 if RFC 9421 fails', async () => {
    const url = nockFormat({
      username: REMOTE_PROFILE_USER,
      type: 'note',
      num: 102,
      domain: DOUBLE_KNOCK_HOST
    })
    const note = await makeObject(REMOTE_PROFILE_USER, 'note', 102, DOUBLE_KNOCK_HOST)
    const noteText = await note.write({ useOriginalContext: true })
    const requests = []
    let requestNumber = 0

    nock(`https://${DOUBLE_KNOCK_HOST}`)
      .get('/user/activitypubclientevan/note/102')
      .twice()
      .reply(function (request) {
        requestNumber += 1
        requests.push(Object.fromEntries(request.headers))
        return (requestNumber === 1)
          ? [403, 'forbidden']
          : [200, noteText, { 'Content-Type': 'application/activity+json' }]
      })

    const obj = await client.get(url, LOCAL_SIGNING_USER)
    assert.ok(obj)
    assert.strictEqual(requests.length, 2)
    assertRfc9421GetHeaders(requests[0], LOCAL_SIGNING_USER)
    assertDraftCavageGetHeaders(requests[1], LOCAL_SIGNING_USER)
  })

  it('does not send RFC 9421 after an RFC 9421 failure plus draft-cavage-12 success', async () => {
    const firstUrl = nockFormat({
      username: REMOTE_PROFILE_USER,
      type: 'note',
      num: 103,
      domain: CACHED_DRAFT_HOST
    })
    const secondUrl = nockFormat({
      username: REMOTE_PROFILE_USER,
      type: 'note',
      num: 104,
      domain: CACHED_DRAFT_HOST
    })
    const firstNote = await makeObject(REMOTE_PROFILE_USER, 'note', 103, CACHED_DRAFT_HOST)
    const secondNote = await makeObject(REMOTE_PROFILE_USER, 'note', 104, CACHED_DRAFT_HOST)
    const firstNoteText = await firstNote.write({ useOriginalContext: true })
    const secondNoteText = await secondNote.write({ useOriginalContext: true })
    const firstRequests = []
    const secondRequests = []
    let firstRequestNumber = 0

    nock(`https://${CACHED_DRAFT_HOST}`)
      .get('/user/activitypubclientevan/note/103')
      .twice()
      .reply(function (request) {
        firstRequestNumber += 1
        firstRequests.push(Object.fromEntries(request.headers))
        return (firstRequestNumber === 1)
          ? [403, 'forbidden']
          : [200, firstNoteText, { 'Content-Type': 'application/activity+json' }]
      })
      .get('/user/activitypubclientevan/note/104')
      .reply(function (request) {
        secondRequests.push(Object.fromEntries(request.headers))
        return [200, secondNoteText, { 'Content-Type': 'application/activity+json' }]
      })

    await client.get(firstUrl, LOCAL_SIGNING_USER)
    await client.get(secondUrl, LOCAL_SIGNING_USER)

    assert.strictEqual(firstRequests.length, 2)
    assertRfc9421GetHeaders(firstRequests[0], LOCAL_SIGNING_USER)
    assertDraftCavageGetHeaders(firstRequests[1], LOCAL_SIGNING_USER)
    assert.strictEqual(secondRequests.length, 1)
    assertDraftCavageGetHeaders(secondRequests[0], LOCAL_SIGNING_USER)
  })

  it('sends RFC 9421 again after a cached draft-cavage-12 policy expires', async () => {
    const firstUrl = nockFormat({
      username: REMOTE_PROFILE_USER,
      type: 'note',
      num: 105,
      domain: EXPIRED_DRAFT_HOST
    })
    const secondUrl = nockFormat({
      username: REMOTE_PROFILE_USER,
      type: 'note',
      num: 106,
      domain: EXPIRED_DRAFT_HOST
    })
    const firstNote = await makeObject(REMOTE_PROFILE_USER, 'note', 105, EXPIRED_DRAFT_HOST)
    const secondNote = await makeObject(REMOTE_PROFILE_USER, 'note', 106, EXPIRED_DRAFT_HOST)
    const firstNoteText = await firstNote.write({ useOriginalContext: true })
    const secondNoteText = await secondNote.write({ useOriginalContext: true })
    const firstRequests = []
    const secondRequests = []
    let firstRequestNumber = 0
    let secondRequestNumber = 0

    nock(`https://${EXPIRED_DRAFT_HOST}`)
      .get('/user/activitypubclientevan/note/105')
      .twice()
      .reply(function (request) {
        firstRequestNumber += 1
        firstRequests.push(Object.fromEntries(request.headers))
        return (firstRequestNumber === 1)
          ? [403, 'forbidden']
          : [200, firstNoteText, { 'Content-Type': 'application/activity+json' }]
      })
      .get('/user/activitypubclientevan/note/106')
      .twice()
      .reply(function (request) {
        secondRequestNumber += 1
        secondRequests.push(Object.fromEntries(request.headers))
        return (secondRequestNumber === 1)
          ? [403, 'forbidden']
          : [200, secondNoteText, { 'Content-Type': 'application/activity+json' }]
      })

    await client.get(firstUrl, LOCAL_SIGNING_USER)
    await connection.query(
      'UPDATE signature_policy SET expiry = ? WHERE origin = ?',
      { replacements: [new Date(Date.now() - 1000), `https://${EXPIRED_DRAFT_HOST}`] }
    )

    await client.get(secondUrl, LOCAL_SIGNING_USER)

    assert.strictEqual(firstRequests.length, 2)
    assertRfc9421GetHeaders(firstRequests[0], LOCAL_SIGNING_USER)
    assertDraftCavageGetHeaders(firstRequests[1], LOCAL_SIGNING_USER)
    assert.strictEqual(secondRequests.length, 2)
    assertRfc9421GetHeaders(secondRequests[0], LOCAL_SIGNING_USER)
    assertDraftCavageGetHeaders(secondRequests[1], LOCAL_SIGNING_USER)
  })

  it('does not fall back on non-auth failures', async () => {
    const url = nockFormat({
      username: REMOTE_PROFILE_USER,
      type: 'note',
      num: 107,
      domain: NO_FALLBACK_HOST
    })
    const requests = []

    nock(`https://${NO_FALLBACK_HOST}`)
      .get('/user/activitypubclientevan/note/107')
      .reply(function (request) {
        requests.push(Object.fromEntries(request.headers))
        return [500, 'internal server error']
      })

    try {
      await client.get(url, LOCAL_SIGNING_USER)
      assert.fail('should have thrown')
    } catch (error) {
      assert.ok(error)
      assert.equal(error.status, 500)
    }

    assert.strictEqual(requests.length, 1)
    assertRfc9421GetHeaders(requests[0], LOCAL_SIGNING_USER)
  })

  it('can iterate over a Collection', async () => {
    const collectionUri = nockFormatPlus({
      domain: REMOTE_HOST,
      username: REMOTE_COLLECTION_USER,
      type: 'Collection',
      num: REMOTE_COLLECTION
    })
    let counter = 0
    for await (const item of client.items(collectionUri)) {
      assert.ok(item)
      counter = counter + 1
    }
    assert.strictEqual(counter, MAX_ITEMS)
  })

  it('can iterate over an OrderedCollection', async () => {
    const collectionUri = nockFormatPlus({
      domain: REMOTE_HOST,
      username: REMOTE_COLLECTION_USER,
      type: 'OrderedCollection',
      num: REMOTE_ORDERED_COLLECTION
    })
    let counter = 0
    for await (const item of client.items(collectionUri)) {
      assert.ok(item)
      counter = counter + 1
    }
    assert.strictEqual(counter, MAX_ITEMS)
  })

  it('can iterate over a paged Collection', async () => {
    const collectionUri = nockFormatPlus({
      domain: REMOTE_HOST,
      username: REMOTE_COLLECTION_USER,
      type: 'PagedCollection', // Fake type
      num: REMOTE_PAGED_COLLECTION
    })
    let counter = 0
    for await (const item of client.items(collectionUri)) {
      assert.ok(item)
      counter = counter + 1
    }
    assert.strictEqual(counter, 5 * MAX_ITEMS)
  })

  it('can iterate over a paged OrderedCollection', async () => {
    const collectionUri = nockFormatPlus({
      domain: REMOTE_HOST,
      username: REMOTE_COLLECTION_USER,
      type: 'PagedOrderedCollection', // Fake type
      num: REMOTE_PAGED_ORDERED_COLLECTION
    })
    let counter = 0
    for await (const item of client.items(collectionUri)) {
      assert.ok(item)
      counter = counter + 1
    }
    assert.strictEqual(counter, 5 * MAX_ITEMS)
  })

  for (const type of ['Collection', 'OrderedCollection']) {
    for (const pageToCheck of [1, 2]) {
      it(`uses the supplied username for ${type} page ${pageToCheck}`, async () => {
        const path = `/authenticated-pagination/${type}/${pageToCheck}`
        const collectionUri = `https://${REMOTE_HOST}${path}`
        const itemIds = [1, 2].map(num => `${collectionUri}/item/${num}`)
        const requests = new Map()
        const scope = nock(`https://${REMOTE_HOST}`)
        const responses = [
          {
            id: collectionUri,
            type,
            first: `${collectionUri}/page/1`
          },
          {
            id: `${collectionUri}/page/1`,
            type: `${type}Page`,
            partOf: collectionUri,
            next: `${collectionUri}/page/2`,
            [type === 'Collection' ? 'items' : 'orderedItems']: [itemIds[0]]
          },
          {
            id: `${collectionUri}/page/2`,
            type: `${type}Page`,
            partOf: collectionUri,
            [type === 'Collection' ? 'items' : 'orderedItems']: [itemIds[1]]
          }
        ]

        for (const response of responses) {
          scope.get(new URL(response.id).pathname).reply(function (request) {
            requests.set(response.id, Object.fromEntries(request.headers))
            return [200, {
              '@context': 'https://www.w3.org/ns/activitystreams',
              ...response
            }, { 'Content-Type': 'application/activity+json' }]
          })
        }

        const actualIds = []
        for await (const item of client.items(collectionUri, LOCAL_SIGNING_USER)) {
          actualIds.push(item.id)
        }

        assert.deepStrictEqual(actualIds, itemIds)
        assert.ok(scope.isDone(), 'the collection and both pages must be fetched')
        assertRfc9421GetHeaders(requests.get(collectionUri), LOCAL_SIGNING_USER)
        assertRfc9421GetHeaders(requests.get(`${collectionUri}/page/${pageToCheck}`), LOCAL_SIGNING_USER)
      })
    }
  }

  it('sends a relay subscription with full Public URL', async () => {
    const PUBLIC = 'https://www.w3.org/ns/activitystreams#Public'
    const obj = as2.follow()
      .actor(`${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}`)
      .object(PUBLIC)
      .to(`https://${REMOTE_HOST}/user/${REMOTE_RELAY_USER}`)
      .publishedNow()
      .get()
    const inbox = REMOTE_INBOX
    await client.post(inbox, obj, LOCAL_SIGNING_USER)
    const body = JSON.parse(getBody(inbox))
    assert.strictEqual(typeof body.object, 'string')
    assert.strictEqual(body.object, PUBLIC)
  })

  it('sends a relay unsubscription with full Public URL', async () => {
    const PUBLIC = 'https://www.w3.org/ns/activitystreams#Public'
    const obj = as2.follow()
      .actor(`${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}`)
      .object(PUBLIC)
      .to(`https://${REMOTE_HOST}/user/${REMOTE_RELAY_USER}`)
      .publishedNow()
      .get()
    const undo = as2.undo()
      .actor(`${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}`)
      .object(obj)
      .to(`https://${REMOTE_HOST}/user/${REMOTE_RELAY_USER}`)
      .publishedNow()
      .get()
    const inbox = REMOTE_INBOX
    await client.post(inbox, undo, LOCAL_SIGNING_USER)
    const body = JSON.parse(getBody(inbox))
    assert.strictEqual(typeof body.object?.object, 'string')
    assert.strictEqual(body.object?.object, PUBLIC)
  })

  it('does not wait for the first request to a limited server', async () => {
    const id = nockFormat({
      username: LIMITED_USER_1,
      type: 'note',
      num: 1,
      domain: LIMITED_HOST
    })
    const startTime = new Date()
    await client.get(id)
    const endTime = new Date()
    assert.ok(endTime - startTime < EPSILON, `${endTime - startTime} > ${EPSILON}`)
  })

  it('waits for the next requests to a limited server', async () => {
    const startTime = new Date()
    for (let i = 0; i < 10; i++) {
      const id = nockFormat({
        username: LIMITED_USER_2,
        type: 'note',
        num: i,
        domain: LIMITED_HOST
      })
      await client.get(id)
    }
    const endTime = new Date()
    assert.ok(endTime - startTime > EPSILON, `${endTime - startTime} > ${EPSILON}`)
  })

  describe('with a cache', async () => {
    const CACHED_NOTE = `https://${REMOTE_HOST}/user/${REMOTE_PROFILE_USER}/note/100`

    it('no cache record: hits the remote server', async () => {
      await client.get(CACHED_NOTE, LOCAL_SIGNING_USER)
      const h = getRequestHeaders(CACHED_NOTE)
      assert.ok(h)
    })

    it('unexpired cache record: does not hit the server', async () => {
      const cachedObject = { id: CACHED_NOTE, type: 'Note', content: 'cached' }
      await remoteObjectCache.set(CACHED_NOTE, LOCAL_SIGNING_USER, cachedObject, new Headers({ 'cache-control': 'max-age=3600' }))
      const result = await client.get(CACHED_NOTE, LOCAL_SIGNING_USER)
      assert.ok(result)
      assert.equal(result.id, CACHED_NOTE)
      const h = getRequestHeaders(CACHED_NOTE)
      assert.equal(h, undefined)
    })

    it('expired cache record: hits server with If-None-Match and If-Modified-Since', async () => {
      const cachedObject = { id: CACHED_NOTE, type: 'Note', content: 'cached' }
      const etag = '"abc123"'
      const lastModified = new Date(Date.now() - 24 * 60 * 60 * 1000).toUTCString()
      await remoteObjectCache.set(CACHED_NOTE, LOCAL_SIGNING_USER, cachedObject, new Headers({
        'cache-control': 'no-cache',
        etag,
        'last-modified': lastModified
      }))
      await client.get(CACHED_NOTE, LOCAL_SIGNING_USER)
      const h = getRequestHeaders(CACHED_NOTE)
      assert.ok(h)
      assert.equal(h['if-none-match'], etag)
      assert.equal(h['if-modified-since'], lastModified)
    })

    it('expired cache record with no etag or last-modified: does not send conditional headers', async () => {
      const cachedObject = { id: CACHED_NOTE, type: 'Note', content: 'cached' }
      await remoteObjectCache.set(CACHED_NOTE, LOCAL_SIGNING_USER, cachedObject, new Headers({
        'cache-control': 'no-cache'
      }))
      await client.get(CACHED_NOTE, LOCAL_SIGNING_USER)
      const h = getRequestHeaders(CACHED_NOTE)
      assert.ok(h)
      assert.equal(h['if-none-match'], undefined)
      assert.equal(h['if-modified-since'], undefined)
    })
  })

  it('throws on get() to a private IP address', async () => {
    const url = 'https://192.168.0.1/user/test/note/1'
    nock.restore()
    try {
      await assert.rejects(
        () => strictClient.get(url, LOCAL_SIGNING_USER),
        (err) => {
          assert.strictEqual(err.name, 'FetchError')
          assert.match(err.message, /Private network address 192\.168\.0\.1/)
          return true
        }
      )
    } finally {
      nock.activate()
    }
  })

  it('throws on post() to a private IP address', async () => {
    const url = 'https://192.168.0.1/user/test/inbox'
    const obj = as2.note()
      .content('test')
      .publishedNow()
      .get()
    nock.restore()
    try {
      await assert.rejects(
        () => strictClient.post(url, obj, LOCAL_SIGNING_USER),
        (err) => {
          assert.strictEqual(err.name, 'FetchError')
          assert.match(err.message, /Private network address 192\.168\.0\.1/)
          return true
        }
      )
    } finally {
      nock.activate()
    }
  })

  it('throws on get() with http: URL', async () => {
    const url = 'http://93.184.216.34/user/test/note/1'
    await assert.rejects(
      () => strictClient.get(url, LOCAL_SIGNING_USER),
      (err) => {
        assert.strictEqual(err.name, 'ProtocolError')
        return true
      }
    )
  })

  it('throws on post() with http: URL', async () => {
    const url = 'http://93.184.216.34/user/test/inbox'
    const obj = as2.note()
      .content('test')
      .publishedNow()
      .get()
    await assert.rejects(
      () => strictClient.post(url, obj, LOCAL_SIGNING_USER),
      (err) => {
        assert.strictEqual(err.name, 'ProtocolError')
        return true
      }
    )
  })

  it('throws on get() with unsupported protocol', async () => {
    const url = 'ftp://social.example.com/user/test/note/1'
    await assert.rejects(
      () => strictClient.get(url, LOCAL_SIGNING_USER),
      (err) => {
        assert.strictEqual(err.name, 'ProtocolError')
        return true
      }
    )
  })

  it('throws on post() with unsupported protocol', async () => {
    const url = 'ftp://social.example.com/user/test/inbox'
    const obj = as2.note()
      .content('test')
      .publishedNow()
      .get()
    await assert.rejects(
      () => strictClient.post(url, obj, LOCAL_SIGNING_USER),
      (err) => {
        assert.strictEqual(err.name, 'ProtocolError')
        return true
      }
    )
  })

  describe('with allowPrivate SafeFetcher', async () => {
    let unsafeClient = null

    before(() => {
      const permissiveFetcher = new SafeFetcher(new DomainBlocker(null, connection, logger), { allowPrivate: true })
      unsafeClient = new ActivityPubClient(
        keyStorage,
        formatter,
        signer,
        digester,
        logger,
        throttler,
        remoteObjectCache,
        policyStorage,
        permissiveFetcher,
        domainBlocker
      )
    })

    it('throws on get() with http: URL to public address', async () => {
      const url = 'http://93.184.216.34/user/test/note/1'
      await assert.rejects(
        () => unsafeClient.get(url, LOCAL_SIGNING_USER),
        (err) => {
          assert.strictEqual(err.name, 'ProtocolError')
          return true
        }
      )
    })

    it('throws on post() with http: URL to public address', async () => {
      const url = 'http://93.184.216.34/user/test/inbox'
      const obj = as2.note()
        .content('test')
        .publishedNow()
        .get()
      await assert.rejects(
        () => unsafeClient.post(url, obj, LOCAL_SIGNING_USER),
        (err) => {
          assert.strictEqual(err.name, 'ProtocolError')
          return true
        }
      )
    })

    it('throws on get() with unsupported protocol', async () => {
      const url = 'ftp://social.example.com/user/test/note/1'
      await assert.rejects(
        () => unsafeClient.get(url, LOCAL_SIGNING_USER),
        (err) => {
          assert.strictEqual(err.name, 'ProtocolError')
          return true
        }
      )
    })
  })

  it('does not store a policy after a successful RFC 9421 GET', async () => {
    const url = nockFormat({
      username: REMOTE_PROFILE_USER,
      type: 'note',
      num: 108,
      domain: RFC9421_NO_CACHE_HOST
    })
    const note = await makeObject(REMOTE_PROFILE_USER, 'note', 108, RFC9421_NO_CACHE_HOST)
    const noteText = await note.write({ useOriginalContext: true })
    const requests = []

    nock(`https://${RFC9421_NO_CACHE_HOST}`)
      .get('/user/activitypubclientevan/note/108')
      .reply(function (request) {
        requests.push(Object.fromEntries(request.headers))
        return [200, noteText, { 'Content-Type': 'application/activity+json' }]
      })

    await client.get(url, LOCAL_SIGNING_USER)

    assert.strictEqual(requests.length, 1)
    assertRfc9421GetHeaders(requests[0], LOCAL_SIGNING_USER)
    const stored = await policyStorage.get(`https://${RFC9421_NO_CACHE_HOST}`)
    assert.strictEqual(stored, null)
  })

  it('does not store a policy after a successful RFC 9421 POST', async () => {
    const inbox = nockFormat({
      username: REMOTE_PROFILE_USER,
      collection: 'inbox',
      domain: RFC9421_NO_CACHE_POST_HOST
    })
    const obj = as2.follow()
      .actor(`${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}`)
      .object(`https://${RFC9421_NO_CACHE_POST_HOST}/user/${REMOTE_PROFILE_USER}`)
      .to(`https://${RFC9421_NO_CACHE_POST_HOST}/user/${REMOTE_PROFILE_USER}`)
      .publishedNow()
      .get()
    const requests = []

    nock(`https://${RFC9421_NO_CACHE_POST_HOST}`)
      .post(`/user/${REMOTE_PROFILE_USER}/inbox`)
      .reply(function (request) {
        requests.push(Object.fromEntries(request.headers))
        return [202, 'accepted']
      })

    await client.post(inbox, obj, LOCAL_SIGNING_USER)

    assert.strictEqual(requests.length, 1)
    assertRfc9421PostHeaders(requests[0], LOCAL_SIGNING_USER)
    const stored = await policyStorage.get(`https://${RFC9421_NO_CACHE_POST_HOST}`)
    assert.strictEqual(stored, null)
  })

  it('sends draft-cavage-12 if RFC 9421 returns 400 on GET', async () => {
    const url = nockFormat({
      username: REMOTE_PROFILE_USER,
      type: 'note',
      num: 109,
      domain: BAD_REQUEST_HOST
    })
    const note = await makeObject(REMOTE_PROFILE_USER, 'note', 109, BAD_REQUEST_HOST)
    const noteText = await note.write({ useOriginalContext: true })
    const requests = []
    let requestNumber = 0

    nock(`https://${BAD_REQUEST_HOST}`)
      .get('/user/activitypubclientevan/note/109')
      .twice()
      .reply(function (request) {
        requestNumber += 1
        requests.push(Object.fromEntries(request.headers))
        return (requestNumber === 1)
          ? [400, 'bad request']
          : [200, noteText, { 'Content-Type': 'application/activity+json' }]
      })

    const obj = await client.get(url, LOCAL_SIGNING_USER)
    assert.ok(obj)
    assert.strictEqual(requests.length, 2)
    assertRfc9421GetHeaders(requests[0], LOCAL_SIGNING_USER)
    assertDraftCavageGetHeaders(requests[1], LOCAL_SIGNING_USER)
  })

  it('sends draft-cavage-12 if RFC 9421 returns 400 on POST', async () => {
    const inbox = nockFormat({
      username: REMOTE_PROFILE_USER,
      collection: 'inbox',
      domain: BAD_REQUEST_POST_HOST
    })
    const obj = as2.follow()
      .actor(`${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}`)
      .object(`https://${BAD_REQUEST_POST_HOST}/user/${REMOTE_PROFILE_USER}`)
      .to(`https://${BAD_REQUEST_POST_HOST}/user/${REMOTE_PROFILE_USER}`)
      .publishedNow()
      .get()
    const requests = []
    let requestNumber = 0

    nock(`https://${BAD_REQUEST_POST_HOST}`)
      .post(`/user/${REMOTE_PROFILE_USER}/inbox`)
      .twice()
      .reply(function (request) {
        requestNumber += 1
        requests.push(Object.fromEntries(request.headers))
        return (requestNumber === 1)
          ? [400, 'bad request']
          : [202, 'accepted']
      })

    await client.post(inbox, obj, LOCAL_SIGNING_USER)

    assert.strictEqual(requests.length, 2)
    assertRfc9421PostHeaders(requests[0], LOCAL_SIGNING_USER)
    assertDraftCavagePostHeaders(requests[1])
  })

  it('falls back to draft-cavage-12 when stored policy is rfc9421 and GET fails', async () => {
    const url = nockFormat({
      username: REMOTE_PROFILE_USER,
      type: 'note',
      num: 110,
      domain: LEGACY_RFC9421_HOST
    })
    const note = await makeObject(REMOTE_PROFILE_USER, 'note', 110, LEGACY_RFC9421_HOST)
    const noteText = await note.write({ useOriginalContext: true })
    const requests = []
    let requestNumber = 0

    await policyStorage.set(
      `https://${LEGACY_RFC9421_HOST}`,
      SignaturePolicyStorage.RFC9421
    )

    nock(`https://${LEGACY_RFC9421_HOST}`)
      .get('/user/activitypubclientevan/note/110')
      .twice()
      .reply(function (request) {
        requestNumber += 1
        requests.push(Object.fromEntries(request.headers))
        return (requestNumber === 1)
          ? [400, 'bad request']
          : [200, noteText, { 'Content-Type': 'application/activity+json' }]
      })

    const obj = await client.get(url, LOCAL_SIGNING_USER)
    assert.ok(obj)
    assert.strictEqual(requests.length, 2)
    assertRfc9421GetHeaders(requests[0], LOCAL_SIGNING_USER)
    assertDraftCavageGetHeaders(requests[1], LOCAL_SIGNING_USER)
    const stored = await policyStorage.get(`https://${LEGACY_RFC9421_HOST}`)
    assert.strictEqual(stored, SignaturePolicyStorage.DRAFT_CAVAGE_12)
  })

  it('falls back to draft-cavage-12 when stored policy is rfc9421 and POST fails', async () => {
    const inbox = nockFormat({
      username: REMOTE_PROFILE_USER,
      collection: 'inbox',
      domain: LEGACY_RFC9421_POST_HOST
    })
    const obj = as2.follow()
      .actor(`${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}`)
      .object(`https://${LEGACY_RFC9421_POST_HOST}/user/${REMOTE_PROFILE_USER}`)
      .to(`https://${LEGACY_RFC9421_POST_HOST}/user/${REMOTE_PROFILE_USER}`)
      .publishedNow()
      .get()
    const requests = []
    let requestNumber = 0

    await policyStorage.set(
      `https://${LEGACY_RFC9421_POST_HOST}`,
      SignaturePolicyStorage.RFC9421
    )

    nock(`https://${LEGACY_RFC9421_POST_HOST}`)
      .post(`/user/${REMOTE_PROFILE_USER}/inbox`)
      .twice()
      .reply(function (request) {
        requestNumber += 1
        requests.push(Object.fromEntries(request.headers))
        return (requestNumber === 1)
          ? [400, 'bad request']
          : [202, 'accepted']
      })

    await client.post(inbox, obj, LOCAL_SIGNING_USER)

    assert.strictEqual(requests.length, 2)
    assertRfc9421PostHeaders(requests[0], LOCAL_SIGNING_USER)
    assertDraftCavagePostHeaders(requests[1])
    const stored = await policyStorage.get(`https://${LEGACY_RFC9421_POST_HOST}`)
    assert.strictEqual(stored, SignaturePolicyStorage.DRAFT_CAVAGE_12)
  })

  it('resends the original activity body on draft-cavage-12 fallback POST', async () => {
    const inbox = nockFormat({
      username: REMOTE_PROFILE_USER,
      collection: 'inbox',
      domain: FALLBACK_BODY_POST_HOST
    })
    const obj = as2.follow()
      .actor(`${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}`)
      .object(`https://${FALLBACK_BODY_POST_HOST}/user/${REMOTE_PROFILE_USER}`)
      .to(`https://${FALLBACK_BODY_POST_HOST}/user/${REMOTE_PROFILE_USER}`)
      .publishedNow()
      .get()
    const bodies = []
    let requestNumber = 0

    nock(`https://${FALLBACK_BODY_POST_HOST}`)
      .post(`/user/${REMOTE_PROFILE_USER}/inbox`)
      .twice()
      .reply(async function (request) {
        requestNumber += 1
        bodies.push(await request.text())
        return (requestNumber === 1)
          ? [400, JSON.stringify({ error: 'missing signature header' }), { 'Content-Type': 'application/json' }]
          : [202, 'accepted']
      })

    await client.post(inbox, obj, LOCAL_SIGNING_USER)

    assert.strictEqual(bodies.length, 2)
    const first = typeof bodies[0] === 'string' ? JSON.parse(bodies[0]) : bodies[0]
    const second = typeof bodies[1] === 'string' ? JSON.parse(bodies[1]) : bodies[1]
    assert.strictEqual(first.type, 'Follow')
    assert.strictEqual(
      first.actor,
      `${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}`
    )
    assert.strictEqual(
      second.type,
      'Follow',
      `retry body should be the original Follow activity, got ${JSON.stringify(second)}`
    )
    assert.strictEqual(
      second.actor,
      `${LOCAL_ORIGIN}/user/${LOCAL_SIGNING_USER}`,
      `retry body should preserve the original actor, got ${JSON.stringify(second)}`
    )
    assert.deepStrictEqual(second, first)
  })

  it('falls back to draft-cavage-12 when RFC 9421 signed getKey returns 404', async () => {
    const id = `https://${AUTH_404_HOST}/user/${REMOTE_PROFILE_USER}/publickey`
    const keyBody = JSON.stringify({
      '@context': [
        'https://www.w3.org/ns/activitystreams',
        'https://w3id.org/security/v1'
      ],
      id,
      owner: `https://${AUTH_404_HOST}/user/${REMOTE_PROFILE_USER}`,
      type: 'CryptographicKey'
    })
    const requests = []
    let requestNumber = 0

    nock(`https://${AUTH_404_HOST}`)
      .get(`/user/${REMOTE_PROFILE_USER}/publickey`)
      .times(3)
      .reply(function (request) {
        requestNumber += 1
        requests.push(Object.fromEntries(request.headers))
        if (requestNumber < 3) {
          return [
            404,
            '{"success":false,"error":"Not found"}',
            { 'Content-Type': 'application/json' }
          ]
        }
        return [
          200,
          keyBody,
          { 'Content-Type': 'application/activity+json' }
        ]
      })

    const obj = await client.getKey(id)
    assert.ok(obj)
    assert.strictEqual(requests.length, 3)
    assert.equal(requests[0].signature, undefined)
    assert.equal(requests[0]['signature-input'], undefined)
    assertRfc9421GetHeaders(requests[1], LOCAL_HOST)
    assertDraftCavageGetHeaders(requests[2], LOCAL_HOST)
  })

  it('falls back to draft-cavage-12 when RFC 9421 signed getKey returns 410', async () => {
    const id = `https://${AUTH_410_HOST}/user/${REMOTE_PROFILE_USER}/publickey`
    const keyBody = JSON.stringify({
      '@context': [
        'https://www.w3.org/ns/activitystreams',
        'https://w3id.org/security/v1'
      ],
      id,
      owner: `https://${AUTH_410_HOST}/user/${REMOTE_PROFILE_USER}`,
      type: 'CryptographicKey'
    })
    const requests = []
    let requestNumber = 0

    nock(`https://${AUTH_410_HOST}`)
      .get(`/user/${REMOTE_PROFILE_USER}/publickey`)
      .times(3)
      .reply(function (request) {
        requestNumber += 1
        requests.push(Object.fromEntries(request.headers))
        if (requestNumber === 1) {
          return [401, 'unauthorized', { 'Content-Type': 'text/plain' }]
        }
        if (requestNumber === 2) {
          return [410, 'gone', { 'Content-Type': 'text/plain' }]
        }
        return [
          200,
          keyBody,
          { 'Content-Type': 'application/activity+json' }
        ]
      })

    const obj = await client.getKey(id)
    assert.ok(obj)
    assert.strictEqual(requests.length, 3)
    assert.equal(requests[0].signature, undefined)
    assert.equal(requests[0]['signature-input'], undefined)
    assertRfc9421GetHeaders(requests[1], LOCAL_HOST)
    assertDraftCavageGetHeaders(requests[2], LOCAL_HOST)
  })

  it('retries signed when unsigned getKey returns 410', async () => {
    const id = `https://${UNSIGNED_410_HOST}/user/${REMOTE_PROFILE_USER}/publickey`
    const keyBody = JSON.stringify({
      '@context': [
        'https://www.w3.org/ns/activitystreams',
        'https://w3id.org/security/v1'
      ],
      id,
      owner: `https://${UNSIGNED_410_HOST}/user/${REMOTE_PROFILE_USER}`,
      type: 'CryptographicKey'
    })
    const requests = []
    let requestNumber = 0

    nock(`https://${UNSIGNED_410_HOST}`)
      .get(`/user/${REMOTE_PROFILE_USER}/publickey`)
      .twice()
      .reply(function (request) {
        requestNumber += 1
        requests.push(Object.fromEntries(request.headers))
        if (requestNumber === 1) {
          return [410, 'gone', { 'Content-Type': 'text/plain' }]
        }
        return [
          200,
          keyBody,
          { 'Content-Type': 'application/activity+json' }
        ]
      })

    const obj = await client.getKey(id)
    assert.ok(obj)
    assert.strictEqual(requests.length, 2)
    assert.equal(requests[0].signature, undefined)
    assert.equal(requests[0]['signature-input'], undefined)
    assertRfc9421GetHeaders(requests[1], LOCAL_HOST)
  })

  it('does not retry an unrelated unsigned key fetch returning 500', async () => {
    const origin = `https://${UNSIGNED_500_KEY_HOST}`
    const url = `${origin}/users/keyowner#main-key`
    const requests = []
    const scope = nock(origin)
      .get('/users/keyowner')
      .reply(function (request) {
        requests.push(Object.fromEntries(request.headers))
        return [500, 'Internal Server Error', { 'Content-Type': 'text/plain' }]
      })

    await assert.rejects(() => client.getKey(url), error => error.status === 500)

    assert.ok(scope.isDone())
    assert.strictEqual(requests.length, 1)
    assert.strictEqual(requests[0].signature, undefined)
    assert.strictEqual(requests[0]['signature-input'], undefined)
  })

  it('does not retry an unrelated unsigned GET returning 500', async () => {
    const origin = `https://${UNSIGNED_500_GET_HOST}`
    const url = `${origin}/notes/1`
    const requests = []
    const scope = nock(origin)
      .get('/notes/1')
      .reply(function (request) {
        requests.push(Object.fromEntries(request.headers))
        return [500, 'Internal Server Error', { 'Content-Type': 'text/plain' }]
      })

    await assert.rejects(() => client.get(url), error => error.status === 500)

    assert.ok(scope.isDone())
    assert.strictEqual(requests.length, 1)
    assert.strictEqual(requests[0].signature, undefined)
    assert.strictEqual(requests[0]['signature-input'], undefined)
  })

  it('get() throws BlockedDomainError for a blocked domain', async () => {
    await assert.rejects(
      () => client.get(`https://${BLOCKED_HOST}/user/blocky/note/1`, LOCAL_SIGNING_USER),
      (err) => {
        assert.strictEqual(err.name, 'BlockedDomainError')
        return true
      }
    )
  })

  it('getKey() throws BlockedDomainError for a blocked domain', async () => {
    await assert.rejects(
      () => client.getKey(`https://${BLOCKED_HOST}/user/blocky/publickey`),
      (err) => {
        assert.strictEqual(err.name, 'BlockedDomainError')
        return true
      }
    )
  })

  it('post() throws BlockedDomainError for a blocked domain', async () => {
    const obj = as2.note()
      .content('test')
      .publishedNow()
      .get()
    await assert.rejects(
      () => client.post(`https://${BLOCKED_HOST}/user/blocky/inbox`, obj, LOCAL_SIGNING_USER),
      (err) => {
        assert.strictEqual(err.name, 'BlockedDomainError')
        return true
      }
    )
  })

  it('items() throws BlockedDomainError for a blocked domain', async () => {
    await assert.rejects(
      () => client.items(`https://${BLOCKED_HOST}/user/blocky/collection/1`, LOCAL_SIGNING_USER).next(),
      (err) => {
        assert.strictEqual(err.name, 'BlockedDomainError')
        return true
      }
    )
  })
})
