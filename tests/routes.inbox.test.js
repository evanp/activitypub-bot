import { noCorsTests } from './utils/cors.js'
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

import crypto from 'node:crypto'
import request from 'supertest'
import { nockSetup, nockSignature, nockFormat, nockMessageSignature } from '@evanp/activitypub-nock'

import as2 from '../lib/activitystreams.js'
import { makeApp } from '../lib/app.js'
import DoNothingBot from '../lib/bots/donothing.js'

import { makeDigest } from './utils/digest.js'
import { cleanupTestData, getTestDatabaseUrl, getTestRedisUrl, cleanupRedis } from './utils/db.js'
import EventLoggingBot from './fixtures/eventloggingbot.js'
import { receiveUnicodeActivity } from './utils/unicode-receive.js'
import { assertAcceptSignature } from './utils/rfc9421-assertions.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const BASIC_BLOCKLIST = resolve(__dirname, 'fixtures', 'blocklist-basic.csv')

describe('routes.inbox', async () => {
  const LOCAL_HOST = 'local.routes-inbox.test'
  const REMOTE_HOST = 'remote.routes-inbox.test'
  const BOT_USERNAME = 'routesinboxtestreadonly'
  const INBOX_BOT_1 = 'routesinboxtest1'
  const INBOX_BOT_2 = 'routesinboxtest2'
  const INBOX_BOT_3 = 'routesinboxtest3'
  const INBOX_BOT_4 = 'routesinboxtest4'
  const INBOX_BOT_5 = 'routesinboxtest5'
  const INBOX_BOT_6 = 'routesinboxtest6'
  const INBOX_BOT_7 = 'routesinboxtest7'
  const INBOX_BOT_8 = 'routesinboxtest8'
  const INBOX_BOT_BLOCKED = 'routesinboxtestblocked'
  const LOGGING_BOT = 'routesinboxtestlogging1'
  const REMOTE_ACTOR_1 = 'routesinboxtestactor1'
  const REMOTE_ACTOR_2 = 'routesinboxtestactor2'
  const REMOTE_ACTOR_3 = 'routesinboxtestactor3'
  const REMOTE_ACTOR_4 = 'routesinboxtestactor4'
  const REMOTE_ACTOR_5 = 'routesinboxtestactor5'
  const REMOTE_ACTOR_6 = 'routesinboxtestactor6'
  const REMOTE_ACTOR_7 = 'routesinboxtestactor7'
  const REMOTE_ACTOR_BLOCKED = 'routesinboxtestactorblk'
  const TEST_USERNAMES = [BOT_USERNAME, INBOX_BOT_1, INBOX_BOT_2, INBOX_BOT_3, INBOX_BOT_4, INBOX_BOT_5, INBOX_BOT_6, INBOX_BOT_7, INBOX_BOT_8, INBOX_BOT_BLOCKED, LOGGING_BOT]
  const host = LOCAL_HOST
  const origin = `https://${host}`
  const databaseUrl = getTestDatabaseUrl()
  const lb = new EventLoggingBot(LOGGING_BOT)
  const testBots = {
    [BOT_USERNAME]: new DoNothingBot(BOT_USERNAME),
    [INBOX_BOT_1]: new DoNothingBot(INBOX_BOT_1),
    [INBOX_BOT_2]: new DoNothingBot(INBOX_BOT_2),
    [INBOX_BOT_3]: new DoNothingBot(INBOX_BOT_3),
    [INBOX_BOT_4]: new DoNothingBot(INBOX_BOT_4),
    [INBOX_BOT_5]: new DoNothingBot(INBOX_BOT_5),
    [INBOX_BOT_6]: new DoNothingBot(INBOX_BOT_6),
    [INBOX_BOT_7]: new DoNothingBot(INBOX_BOT_7),
    [INBOX_BOT_8]: new DoNothingBot(INBOX_BOT_8),
    [INBOX_BOT_BLOCKED]: new DoNothingBot(INBOX_BOT_BLOCKED),
    [LOGGING_BOT]: lb
  }

  function nockFormatDefault (params) {
    return nockFormat({ ...params, domain: params.domain ?? REMOTE_HOST })
  }

  function nockSignatureDefault (params) {
    return nockSignature({ ...params, domain: params.domain ?? REMOTE_HOST })
  }

  let app = null

  before(async () => {
    nockSetup(REMOTE_HOST)
    await cleanupRedis(origin)
    app = await makeApp({
      databaseUrl, origin, bots: testBots, logLevel: 'silent', redisUrl: getTestRedisUrl(), domainBlockFileName: BASIC_BLOCKLIST, allowPrivateNetworkRequests: true
    })
    await app.startWorkers()
    await app.initializeNetwork()
    await cleanupTestData(app.locals.connection, {
      usernames: TEST_USERNAMES,
      localDomain: LOCAL_HOST,
      remoteDomains: [REMOTE_HOST, 'xn--caf-dma.routes-inbox.test']
    })
  })

  after(async () => {
    await cleanupRedis(origin)
    if (!app) {
      return
    }
    await cleanupTestData(app.locals.connection, {
      domainBlockFiles: [BASIC_BLOCKLIST],
      usernames: TEST_USERNAMES,
      localDomain: LOCAL_HOST,
      remoteDomains: [REMOTE_HOST, 'xn--caf-dma.routes-inbox.test']
    })
    await app.cleanup()
  })

  noCorsTests(() => app, () => [
    { path: `/user/${BOT_USERNAME}/inbox`, status: 403 },
    { path: `/user/${BOT_USERNAME}/inbox/1`, status: 403 },
    { path: `/user/${BOT_USERNAME}/inbox`, method: 'POST', status: 401, body: {}, requestHeaders: { Signature: 'invalid' } }
  ])

  it('returns 401 Unauthorized for an unsigned POST to an existing inbox', async () => {
    const activity = await as2.import({
      id: 'https://sender.example/activities/follow',
      type: 'Follow',
      actor: 'https://sender.example/actors/sender',
      object: `${origin}/user/${BOT_USERNAME}`,
      to: `${origin}/user/${BOT_USERNAME}`
    })
    const response = await request(app)
      .post(`/user/${BOT_USERNAME}/inbox`)
      .set('Content-Type', as2.mediaType)
      .send(await activity.write())
    assert.strictEqual(response.status, 401)
    assert.strictEqual(response.type, 'application/problem+json')
    assert.strictEqual(response.body.status, 401)
  })

  for (const { label, headers, status } of [
    { label: 'an unsigned delivery', headers: {} },
    { label: 'an invalid signature', headers: { Signature: 'invalid' }, status: 401 }
  ]) {
    it(`advertises Accept-Signature in response to ${label}`, async () => {
      const response = await request(app)
        .post(`/user/${BOT_USERNAME}/inbox`)
        .set(headers)
        .set('Content-Type', 'application/activity+json')
        .send({})
      if (status !== undefined) {
        assert.strictEqual(response.status, status)
      }
      assertAcceptSignature(response, ['@method', '@target-uri', 'content-digest'])
    })
  }

  for (const { label, username, domain } of [
    { label: 'non-ASCII username', username: 'zoë', domain: REMOTE_HOST },
    { label: 'non-ASCII domain', username: 'unicodeactor', domain: 'café.routes-inbox.test' },
    { label: 'non-ASCII username and domain', username: 'zoë', domain: 'café.routes-inbox.test' }
  ]) {
    it(`receives a signed activity in the actor inbox from an actor with a ${label}`, async () => {
      await receiveUnicodeActivity(app, {
        origin,
        username,
        domain,
        path: `/user/${BOT_USERNAME}/inbox`,
        botName: BOT_USERNAME
      })
    })
  }

  describe('GET /user/{botid}/inbox', async () => {
    let response = null
    it('should work without an error', async () => {
      response = await request(app).get(`/user/${BOT_USERNAME}/inbox`)
    })
    it('should return 403 Forbidden', async () => {
      assert.strictEqual(response.status, 403)
    })
    it('should return Problem Details JSON', async () => {
      assert.strictEqual(response.type, 'application/problem+json')
    })
    it('should return an object', async () => {
      assert.strictEqual(typeof response.body, 'object')
    })
    it('should return an object with a type', async () => {
      assert.strictEqual(typeof response.body.type, 'string')
    })
    it('should return an object with an type matching the request', async () => {
      assert.strictEqual(response.body.type, 'https://w3id.org/fep/c180#principal-not-authorized')
    })
    it('should return an object with a title', async () => {
      assert.strictEqual(typeof response.body.title, 'string')
    })
    it('should return an object with a title matching the request', async () => {
      assert.strictEqual(response.body.title, 'Principal not authorized')
    })
    it('should return an object with a status', async () => {
      assert.strictEqual(typeof response.body.status, 'number')
    })
    it('should return an object with a status matching the request', async () => {
      assert.strictEqual(response.body.status, 403)
    })
    it('should return an object with a detail', async () => {
      assert.strictEqual(typeof response.body.detail, 'string')
    })
    it('should return an object with a detail matching the request', async () => {
      assert.strictEqual(response.body.detail, 'No access to inbox collection')
    })
  })

  describe('GET /user/{botid}/inbox/1', async () => {
    let response = null
    it('should work without an error', async () => {
      response = await request(app).get(`/user/${BOT_USERNAME}/inbox/1`)
    })
    it('should return 403 Forbidden', async () => {
      assert.strictEqual(response.status, 403)
    })
    it('should return Problem Details JSON', async () => {
      assert.strictEqual(response.type, 'application/problem+json')
    })
    it('should return an object', async () => {
      assert.strictEqual(typeof response.body, 'object')
    })
    it('should return an object with a type', async () => {
      assert.strictEqual(typeof response.body.type, 'string')
    })
    it('should return an object with an type matching the request', async () => {
      assert.strictEqual(response.body.type, 'https://w3id.org/fep/c180#principal-not-authorized')
    })
    it('should return an object with a title', async () => {
      assert.strictEqual(typeof response.body.title, 'string')
    })
    it('should return an object with a title matching the request', async () => {
      assert.strictEqual(response.body.title, 'Principal not authorized')
    })
    it('should return an object with a status', async () => {
      assert.strictEqual(typeof response.body.status, 'number')
    })
    it('should return an object with a status matching the request', async () => {
      assert.strictEqual(response.body.status, 403)
    })
    it('should return an object with a detail', async () => {
      assert.strictEqual(typeof response.body.detail, 'string')
    })
    it('should return an object with a detail matching the request', async () => {
      assert.strictEqual(response.body.detail, 'No access to inbox collection')
    })
  })

  describe('can handle an incoming activity', async () => {
    const username = REMOTE_ACTOR_1
    const botName = INBOX_BOT_1
    const path = `/user/${botName}/inbox`
    const url = `${origin}${path}`
    const date = new Date().toUTCString()
    const activity = await as2.import({
      type: 'Activity',
      actor: nockFormatDefault({ username }),
      id: nockFormatDefault({ username, type: 'activity', num: 1 })
    })
    const body = await activity.write()
    const digest = makeDigest(body)
    const signature = await nockSignatureDefault({
      method: 'POST',
      username,
      url,
      digest,
      date
    })
    let response = null
    it('should work without an error', async () => {
      response = await request(app)
        .post(path)
        .set('Origin', 'https://browser.example')
        .send(body)
        .set('Signature', signature)
        .set('Date', date)
        .set('Host', host)
        .set('Digest', digest)
        .set('Content-Type', 'application/activity+json')
      assert.ok(response)
      await app.onIdle()
    })
    it('does not grant CORS access to accepted deliveries', () => {
      assert.strictEqual(response.headers['access-control-allow-origin'], undefined)
    })
    it('should return a 202 status', async () => {
      assert.strictEqual(response.status, 202)
    })
    it('should advertise Accept-Signature', () => {
      assertAcceptSignature(response, ['@method', '@target-uri', 'content-digest'])
    })
    it('should appear in the inbox', async () => {
      const { actorStorage } = app.locals
      assert.strictEqual(
        true,
        await actorStorage.isInCollection(
          botName,
          'inbox',
          activity
        )
      )
    })
  })

  describe('can handle a duplicate incoming activity', async () => {
    const username = REMOTE_ACTOR_2
    const botName = INBOX_BOT_2
    const path = `/user/${botName}/inbox`
    const url = `${origin}${path}`
    const date = new Date().toUTCString()
    const activity = await as2.import({
      type: 'Activity',
      actor: nockFormatDefault({ username }),
      id: nockFormatDefault({ username, type: 'activity', num: 2 }),
      to: 'as:Public'
    })
    const body = await activity.write()
    const digest = makeDigest(body)
    const signature = await nockSignatureDefault({
      method: 'POST',
      username,
      url,
      digest,
      date
    })
    let response = null
    it('should work without an error', async () => {
      response = await request(app)
        .post(path)
        .send(body)
        .set('Signature', signature)
        .set('Date', date)
        .set('Host', host)
        .set('Digest', digest)
        .set('Content-Type', 'application/activity+json')
      assert.ok(response)
      await app.onIdle()
    })
    it('should return a 202 status', async () => {
      assert.strictEqual(response.status, 202)
    })
    it('should appear in the inbox', async () => {
      const { actorStorage } = app.locals
      assert.strictEqual(
        true,
        await actorStorage.isInCollection(
          botName,
          'inbox',
          activity
        )
      )
    })
    it('should fail the second time', async () => {
      response = await request(app)
        .post(path)
        .send(body)
        .set('Signature', signature)
        .set('Date', date)
        .set('Host', host)
        .set('Digest', digest)
        .set('Content-Type', 'application/activity+json')
      assert.ok(response)
      await app.onIdle()
    })
    it('should return a 400 status', async () => {
      assert.strictEqual(response.status, 400)
    })
  })

  describe('rejects a non-activity', async () => {
    const username = REMOTE_ACTOR_3
    const botName = INBOX_BOT_3
    const path = `/user/${botName}/inbox`
    const url = `${origin}${path}`
    const date = new Date().toUTCString()
    const note = await as2.import({
      type: 'Note',
      attributedTo: nockFormatDefault({ username }),
      to: 'as:Public',
      id: nockFormatDefault({ username, type: 'Note', num: 1 })
    })
    const body = await note.write()
    const digest = makeDigest(body)
    const signature = await nockSignatureDefault({
      method: 'POST',
      username,
      url,
      digest,
      date
    })
    let response = null
    it('should work without an error', async () => {
      response = await request(app)
        .post(path)
        .send(body)
        .set('Signature', signature)
        .set('Date', date)
        .set('Host', host)
        .set('Digest', digest)
        .set('Content-Type', 'application/activity+json')
      assert.ok(response)
      await app.onIdle()
    })
    it('should return a 400 status', async () => {
      assert.strictEqual(response.status, 400)
    })
    it('should advertise Accept-Signature', () => {
      assertAcceptSignature(response, ['@method', '@target-uri', 'content-digest'])
    })
    it('should not appear in the inbox', async () => {
      const { actorStorage } = app.locals
      assert.strictEqual(
        false,
        await actorStorage.isInCollection(
          botName,
          'inbox',
          note
        )
      )
    })
  })

  describe('delivers an incoming public activity', async () => {
    const username = REMOTE_ACTOR_4
    const botName = INBOX_BOT_4
    const path = `/user/${botName}/inbox`
    const url = `${origin}${path}`
    const date = new Date().toUTCString()
    let response = null
    let activity
    let body
    let digest
    let signature
    before(async () => {
      const formatter = app.locals.formatter
      activity = await as2.import({
        type: 'Activity',
        actor: nockFormatDefault({ username }),
        id: nockFormatDefault({ username, type: 'activity', num: 1 }),
        to: ['as:Public', formatter.format({ username }), formatter.format({ username: INBOX_BOT_5 })]
      })
      body = await activity.write()
      digest = makeDigest(body)
      signature = await nockSignatureDefault({
        method: 'POST',
        username,
        url,
        digest,
        date
      })
    })
    it('should work without an error', async () => {
      response = await request(app)
        .post(path)
        .send(body)
        .set('Signature', signature)
        .set('Date', date)
        .set('Host', host)
        .set('Digest', digest)
        .set('Content-Type', 'application/activity+json')
      assert.ok(response)
      await app.onIdle()
    })
    it('should return a 202 status', async () => {
      assert.strictEqual(response.status, 202)
    })
    it('should be delivered to onPublic()', async () => {
      assert.ok(lb.publics.has(activity.id))
    })
    it('should deliver to another inbox', async () => {
      const path = `/user/${INBOX_BOT_5}/inbox`
      const url = `${origin}${path}`
      signature = await nockSignatureDefault({
        method: 'POST',
        username,
        url,
        digest,
        date
      })
      response = await request(app)
        .post(path)
        .send(body)
        .set('Signature', signature)
        .set('Date', date)
        .set('Host', host)
        .set('Digest', digest)
        .set('Content-Type', 'application/activity+json')
      assert.ok(response)
      await app.onIdle()
    })
    it('should also return a 202 status', async () => {
      assert.strictEqual(response.status, 202)
    })
    it('should not be delivered to onPublic() a second time', async () => {
      assert.ok(!lb.dupes.has(activity.id))
    })
  })

  it('returns 202 without waiting for a blocked onPublic handler', { timeout: 10000 }, async (t) => {
    const entered = Promise.withResolvers()
    const release = Promise.withResolvers()
    class BlockingBot extends EventLoggingBot {
      async onPublic (activity) {
        entered.resolve(activity.id)
        await release.promise
        await super.onPublic(activity)
      }
    }

    const bot = new BlockingBot('routesinboxtestslow')
    await bot.initialize(await lb._context.duplicate(bot.username))
    testBots[bot.username] = bot
    t.after(() => {
      release.resolve()
      delete testBots[bot.username]
    })

    const username = REMOTE_ACTOR_4
    const path = `/user/${INBOX_BOT_4}/inbox`
    const activity = await as2.import({
      type: 'Activity',
      actor: nockFormatDefault({ username }),
      id: nockFormatDefault({ username, type: 'activity', num: 2 }),
      to: ['as:Public', app.locals.formatter.format({ username: INBOX_BOT_4 })]
    })
    const body = await activity.write()
    const digest = makeDigest(body)
    const date = new Date().toUTCString()
    const signature = await nockSignatureDefault({
      method: 'POST', username, url: `${origin}${path}`, digest, date
    })
    const response = await request(app)
      .post(path)
      .send(body)
      .set('Signature', signature)
      .set('Date', date)
      .set('Host', host)
      .set('Digest', digest)
      .set('Content-Type', 'application/activity+json')
      .timeout({ response: 5000 })

    assert.strictEqual(response.status, 202)
    assert.strictEqual(await entered.promise, activity.id)
    assert.strictEqual(bot.publics.size, 0)
    const [jobs] = await app.locals.connection.query(
      'SELECT payload FROM job WHERE queue_id = ? AND claimed_by IS NOT NULL',
      { replacements: ['deliverpublic'] }
    )
    assert.ok(jobs.some(({ payload }) => {
      const job = JSON.parse(payload)
      return job.botKey === bot.username && job.activity.id === activity.id
    }))

    release.resolve()
    await app.onIdle()
    assert.ok(bot.publics.has(activity.id))
    assert.ok(await app.locals.actorStorage.isInCollection(INBOX_BOT_4, 'inbox', activity))
  })

  describe('rejects an activity with no id', async () => {
    const username = REMOTE_ACTOR_5
    const botName = INBOX_BOT_6
    const path = `/user/${botName}/inbox`
    const url = `${origin}${path}`
    const date = new Date().toUTCString()
    const activity = await as2.import({
      type: 'Activity',
      actor: nockFormatDefault({ username })
    })
    const body = await activity.write()
    const digest = makeDigest(body)
    const signature = await nockSignatureDefault({
      method: 'POST',
      username,
      url,
      digest,
      date
    })
    let response = null
    it('should work without an error', async () => {
      response = await request(app)
        .post(path)
        .send(body)
        .set('Signature', signature)
        .set('Date', date)
        .set('Host', host)
        .set('Digest', digest)
        .set('Content-Type', 'application/activity+json')
      assert.ok(response)
      await app.onIdle()
    })
    it('should return a 400 status', async () => {
      assert.strictEqual(response.status, 400)
    })
  })

  describe('can handle an incoming activity with RFC 9421 signature', async () => {
    const username = REMOTE_ACTOR_6
    const botName = INBOX_BOT_7
    const path = `/user/${botName}/inbox`
    const url = `${origin}${path}`
    const method = 'POST'
    const activity = await as2.import({
      type: 'Activity',
      actor: nockFormatDefault({ username }),
      id: nockFormatDefault({ username, type: 'activity', num: 1 })
    })
    const body = await activity.write()
    const hash = crypto.createHash('sha256').update(body).digest('base64')
    const contentDigest = `sha-256=:${hash}:`
    const keyId = nockFormatDefault({ username, key: true })
    const { 'signature-input': signatureInput, signature } = await nockMessageSignature({
      method,
      url,
      contentDigest,
      username,
      keyId,
      domain: REMOTE_HOST
    })
    let response = null
    it('should work without an error', async () => {
      response = await request(app)
        .post(path)
        .send(body)
        .set('Signature-Input', signatureInput)
        .set('Signature', signature)
        .set('Host', host)
        .set('Content-Digest', contentDigest)
        .set('Content-Type', 'application/activity+json')
      assert.ok(response)
      await app.onIdle()
    })
    it('should return a 202 status', async () => {
      assert.strictEqual(response.status, 202)
    })
    it('should advertise Accept-Signature', () => {
      assertAcceptSignature(response, ['@method', '@target-uri', 'content-digest'])
    })
    it('should appear in the inbox', async () => {
      const { actorStorage } = app.locals
      assert.strictEqual(
        true,
        await actorStorage.isInCollection(botName, 'inbox', activity)
      )
    })
  })

  describe('can handle an incoming activity with extended JSON-LD context URLs', async () => {
    const username = REMOTE_ACTOR_7
    const botName = INBOX_BOT_8
    const path = `/user/${botName}/inbox`
    const url = `${origin}${path}`
    const method = 'POST'
    const actorId = nockFormatDefault({ username })
    const activityId = nockFormatDefault({ username, type: 'activity', num: 1 })
    const body = JSON.stringify({
      '@context': [
        'https://w3id.org/identity/v1',
        'https://www.w3.org/ns/activitystreams',
        'https://w3id.org/security/v1',
        'https://w3id.org/security/data-integrity/v1',
        'https://www.w3.org/ns/did/v1',
        'https://w3id.org/security/multikey/v1',
        'https://gotosocial.org/ns'
      ],
      type: 'Activity',
      id: activityId,
      actor: actorId
    })
    const hash = crypto.createHash('sha256').update(body).digest('base64')
    const contentDigest = `sha-256=:${hash}:`
    const keyId = nockFormatDefault({ username, key: true })
    const { 'signature-input': signatureInput, signature } = await nockMessageSignature({
      method,
      url,
      contentDigest,
      username,
      keyId,
      domain: REMOTE_HOST
    })
    let response = null
    it('should work without an error', async () => {
      response = await request(app)
        .post(path)
        .send(body)
        .set('Signature-Input', signatureInput)
        .set('Signature', signature)
        .set('Host', host)
        .set('Content-Digest', contentDigest)
        .set('Content-Type', 'application/activity+json')
      assert.ok(response)
      await app.onIdle()
    })
    it('should return a 202 status', async () => {
      assert.strictEqual(response.status, 202)
    })
    it('should appear in the inbox', async () => {
      const { actorStorage } = app.locals
      const activity = await as2.import(JSON.parse(body))
      assert.strictEqual(
        true,
        await actorStorage.isInCollection(botName, 'inbox', activity)
      )
    })
  })

  describe('drops an incoming activity with blocked-domain content', async () => {
    const username = REMOTE_ACTOR_BLOCKED
    const botName = INBOX_BOT_BLOCKED
    const path = `/user/${botName}/inbox`
    const url = `${origin}${path}`
    const date = new Date().toUTCString()
    const activity = await as2.import({
      type: 'Activity',
      actor: nockFormatDefault({ username }),
      id: nockFormatDefault({ username, type: 'activity', num: 1 }),
      object: 'https://blocked-one.test/notes/1'
    })
    const body = await activity.write()
    const digest = makeDigest(body)
    const signature = await nockSignatureDefault({
      method: 'POST',
      username,
      url,
      digest,
      date
    })
    let response = null
    it('should work without an error', async () => {
      response = await request(app)
        .post(path)
        .send(body)
        .set('Signature', signature)
        .set('Date', date)
        .set('Host', host)
        .set('Digest', digest)
        .set('Content-Type', 'application/activity+json')
      assert.ok(response)
      await app.onIdle()
    })
    it('should return a 202 status', async () => {
      assert.strictEqual(response.status, 202)
    })
    it('should not appear in the inbox', async () => {
      const { actorStorage } = app.locals
      assert.strictEqual(
        false,
        await actorStorage.isInCollection(botName, 'inbox', activity)
      )
    })
  })
})
