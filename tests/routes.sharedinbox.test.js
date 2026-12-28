import { noCorsTests } from './utils/cors.js'
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

import crypto from 'node:crypto'
import request from 'supertest'
import {
  nockSetup,
  nockSignature,
  nockFormat,
  nockMessageSignature,
  makeActor,
  addFollower,
  addFollowing,
  addToCollection
} from '@evanp/activitypub-nock'

import as2 from '../lib/activitystreams.js'
import { makeApp } from '../lib/app.js'
import DoNothingBot from '../lib/bots/donothing.js'

import { makeDigest } from './utils/digest.js'
import EventLoggingBot from './fixtures/eventloggingbot.js'
import { receiveUnicodeActivity } from './utils/unicode-receive.js'
import { assertNonBlockingPublicDelivery } from './utils/blocked-public-handler.js'
import { assertAcceptSignature } from './utils/rfc9421-assertions.js'
import { cleanupTestData, getTestDatabaseUrl, getTestRedisUrl, cleanupRedis } from './utils/db.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const BASIC_BLOCKLIST = resolve(__dirname, 'fixtures', 'blocklist-basic.csv')

describe('routes.sharedinbox', async () => {
  const LOCAL_HOST = 'local.routes-sharedinbox.test'
  const REMOTE_HOST = 'remote.routes-sharedinbox.test'
  const BOT_READONLY = 'routesharedinboxtestreadonly'
  const BOT_DIRECT = 'routesharedinboxtestdirect'
  const BOT_FOLLOWERS_ONLY_1 = 'routesharedinboxtestfol1'
  const BOT_FOLLOWERS_ONLY_2 = 'routesharedinboxtestfol2'
  const BOT_LOCAL_FOLLOWERS_1 = 'routesharedinboxtestlf1'
  const BOT_LOCAL_FOLLOWERS_2 = 'routesharedinboxtestlf2'
  const BOT_LOCAL_FOLLOWERS_3 = 'routesharedinboxtestlf3'
  const FOLLOWED_BOT = 'routesharedinboxtestfollowed'
  const BOT_LOCAL_FOLLOWING_1 = 'routesharedinboxtestlwg1'
  const BOT_LOCAL_FOLLOWING_2 = 'routesharedinboxtestlwg2'
  const FOLLOWING_BOT = 'routesharedinboxtestfollowing'
  const BOT_REMOTE_FOLLOWING_1 = 'routesharedinboxtestrwg1'
  const BOT_REMOTE_FOLLOWING_2 = 'routesharedinboxtestrwg2'
  const BOT_REMOTE_FOLLOWING_3 = 'routesharedinboxtestrwg3'
  const BOT_REMOTE_COLLECTION_1 = 'routesharedinboxtestrc1'
  const BOT_REMOTE_COLLECTION_2 = 'routesharedinboxtestrc2'
  const BOT_REMOTE_COLLECTION_3 = 'routesharedinboxtestrc3'
  const LOGGING_BOT = 'routesharedinboxtestlogging'
  const REMOTE_ACTOR_1 = 'routesharedinboxtestactor1'
  const REMOTE_ACTOR_2 = 'routesharedinboxtestactor2'
  const REMOTE_ACTOR_3 = 'routesharedinboxtestactor3'
  const REMOTE_ACTOR_4 = 'routesharedinboxtestactor4'
  const REMOTE_ACTOR_5 = 'routesharedinboxtestactor5'
  const REMOTE_ACTOR_6 = 'routesharedinboxtestactor6'
  const REMOTE_ACTOR_7 = 'routesharedinboxtestactor7'
  const REMOTE_ACTOR_8 = 'routesharedinboxtestactor8'
  const REMOTE_ACTOR_9 = 'routesharedinboxtestactor9'
  const REMOTE_ACTOR_10 = 'routesharedinboxtestactor10'
  const BOT_FOLLOW_NO_RECIPIENTS = 'routesharedinboxtestfnr'
  const BOT_RFC9421 = 'routesharedinboxtestrfc9421'
  const REMOTE_ACTOR_11 = 'routesharedinboxtestactor11'
  const BOT_EXTENDED_CONTEXT = 'routesharedinboxtestextctx'
  const REMOTE_ACTOR_12 = 'routesharedinboxtestactor12'
  const BOT_BLOCKED = 'routesharedinboxtestblocked'
  const REMOTE_ACTOR_BLOCKED = 'routesharedinboxtestactorblk'
  const BOT_NAMES_FOLLOWERS_ONLY = [BOT_FOLLOWERS_ONLY_1, BOT_FOLLOWERS_ONLY_2]
  const BOT_NAMES_LOCAL_FOLLOWERS = [BOT_LOCAL_FOLLOWERS_1, BOT_LOCAL_FOLLOWERS_2, BOT_LOCAL_FOLLOWERS_3]
  const BOT_NAMES_LOCAL_FOLLOWING = [BOT_LOCAL_FOLLOWING_1, BOT_LOCAL_FOLLOWING_2]
  const BOT_NAMES_REMOTE_FOLLOWING = [BOT_REMOTE_FOLLOWING_1, BOT_REMOTE_FOLLOWING_2, BOT_REMOTE_FOLLOWING_3]
  const BOT_NAMES_REMOTE_COLLECTION = [BOT_REMOTE_COLLECTION_1, BOT_REMOTE_COLLECTION_2, BOT_REMOTE_COLLECTION_3]
  const doNothingBotUsernames = [
    BOT_READONLY,
    BOT_DIRECT,
    ...BOT_NAMES_FOLLOWERS_ONLY,
    ...BOT_NAMES_LOCAL_FOLLOWERS,
    FOLLOWED_BOT,
    ...BOT_NAMES_LOCAL_FOLLOWING,
    FOLLOWING_BOT,
    ...BOT_NAMES_REMOTE_FOLLOWING,
    ...BOT_NAMES_REMOTE_COLLECTION,
    BOT_FOLLOW_NO_RECIPIENTS,
    BOT_RFC9421,
    BOT_EXTENDED_CONTEXT,
    BOT_BLOCKED
  ]
  const TEST_USERNAMES = [...doNothingBotUsernames, LOGGING_BOT]
  const loggingBot = new EventLoggingBot(LOGGING_BOT)
  const testBots = Object.fromEntries(
    doNothingBotUsernames.map((username) => [username, new DoNothingBot(username)])
  )
  testBots[LOGGING_BOT] = loggingBot
  const host = LOCAL_HOST
  const remoteHost = REMOTE_HOST
  const origin = `https://${host}`
  const databaseUrl = getTestDatabaseUrl()
  let app = null
  let formatter = null
  let actorStorage = null
  let objectStorage = null

  function nockFormatDefault (params) {
    return nockFormat({ ...params, domain: params.domain ?? REMOTE_HOST })
  }

  function nockSignatureDefault (params) {
    return nockSignature({ ...params, domain: params.domain ?? REMOTE_HOST })
  }

  function makeActorDefault (username, domain = REMOTE_HOST) {
    return makeActor(username, domain)
  }

  function addFollowerDefault (username, botId, domain = REMOTE_HOST) {
    return addFollower(username, botId, domain)
  }

  function addFollowingDefault (username, botId, domain = REMOTE_HOST) {
    return addFollowing(username, botId, domain)
  }

  function addToCollectionDefault (username, collection, botId, domain = REMOTE_HOST) {
    return addToCollection(username, collection, botId, domain)
  }

  before(async () => {
    nockSetup(remoteHost)
    await cleanupRedis(origin)
    app = await makeApp({
      allowPrivateNetworkRequests: true,
      databaseUrl,
      origin,
      bots: testBots,
      logLevel: 'silent',
      redisUrl: getTestRedisUrl(),
      domainBlockFileName: BASIC_BLOCKLIST,
      deliveryWorkerCount: databaseUrl === 'sqlite::memory:' ? 1 : undefined
    })
    await app.startWorkers()
    await app.initializeNetwork()
    formatter = app.locals.formatter
    actorStorage = app.locals.actorStorage
    objectStorage = app.locals.objectStorage
    await cleanupTestData(app.locals.connection, {
      usernames: TEST_USERNAMES,
      localDomain: LOCAL_HOST,
      remoteDomains: [REMOTE_HOST, 'xn--caf-dma.routes-sharedinbox.test']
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
      remoteDomains: [REMOTE_HOST, 'xn--caf-dma.routes-sharedinbox.test']
    })
    await app.cleanup()
  })

  noCorsTests(() => app, () => [
    { path: '/shared/inbox', status: 404 },
    { path: '/shared/inbox', method: 'POST', status: 401, body: {}, requestHeaders: { Signature: 'invalid' } }
  ])

  it('returns 401 Unauthorized for an unsigned POST to the shared inbox', async () => {
    const activity = await as2.import({
      id: 'https://sender.example/activities/follow',
      type: 'Follow',
      actor: 'https://sender.example/actors/sender',
      object: `${origin}/user/${BOT_DIRECT}`,
      to: `${origin}/user/${BOT_DIRECT}`
    })
    const response = await request(app)
      .post('/shared/inbox')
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
        .post('/shared/inbox')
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
    { label: 'non-ASCII domain', username: 'unicodeactor', domain: 'café.routes-sharedinbox.test' },
    { label: 'non-ASCII username and domain', username: 'zoë', domain: 'café.routes-sharedinbox.test' }
  ]) {
    it(`receives a signed activity in the shared inbox from an actor with a ${label}`, async () => {
      await receiveUnicodeActivity(app, {
        origin,
        username,
        domain,
        path: '/shared/inbox',
        botName: BOT_DIRECT
      })
    })
  }

  describe('can handle an directly addressed activity', async () => {
    const username = REMOTE_ACTOR_1
    const botName = BOT_DIRECT
    const path = '/shared/inbox'
    const url = `${origin}${path}`
    const date = new Date().toUTCString()
    let response = null
    let signature = null
    let body = null
    let digest = null
    let activity = null
    before(async () => {
      activity = await as2.import({
        type: 'Activity',
        actor: nockFormatDefault({ username }),
        id: nockFormatDefault({ username, type: 'activity', num: 1 }),
        to: formatter.format({ username: botName })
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

  describe('can handle an followers-only activity', async () => {
    const username = REMOTE_ACTOR_2
    const botNames = BOT_NAMES_FOLLOWERS_ONLY
    const path = '/shared/inbox'
    const url = `${origin}${path}`
    const date = new Date().toUTCString()
    let response = null
    let signature = null
    let body = null
    let digest = null
    let activity = null
    let actor = null
    before(async () => {
      actor = await makeActorDefault(username)
      for (const botName of botNames) {
        const botId = formatter.format({ username: botName })
        addFollowerDefault(username, botId)
        await actorStorage.addToCollection(botName, 'following', actor)
      }
      activity = await as2.import({
        type: 'Activity',
        actor: actor.id,
        id: nockFormatDefault({ username, type: 'activity', num: 1 }),
        to: nockFormatDefault({ username, collection: 'followers' })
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
    it('should appear in all inboxes', async () => {
      for (const botName of botNames) {
        assert.strictEqual(
          true,
          await actorStorage.isInCollection(
            botName,
            'inbox',
            activity
          )
        )
      }
    })
  })

  describe('can handle a public activity', async () => {
    const username = REMOTE_ACTOR_3
    const path = '/shared/inbox'
    const url = `${origin}${path}`
    const date = new Date().toUTCString()
    let response = null
    let signature = null
    let body = null
    let digest = null
    let activity = null
    let actor = null
    before(async () => {
      actor = await makeActorDefault(username)
      activity = await as2.import({
        type: 'Activity',
        actor: actor.id,
        id: nockFormatDefault({ username, type: 'activity', num: 1 }),
        to: 'as:Public'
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
    it('should appear in all inboxes', async () => {
      const lb = loggingBot
      assert.ok(lb.publics.has(activity.id))
    })
  })

  it('returns 202 without waiting for a blocked onPublic handler', { timeout: 10000 }, async (t) => {
    await assertNonBlockingPublicDelivery(t, app, {
      path: '/shared/inbox',
      botName: BOT_DIRECT,
      username: REMOTE_ACTOR_3,
      domain: REMOTE_HOST
    })
  })

  describe('can handle an activity to local followers collection', async () => {
    const username = REMOTE_ACTOR_4
    const botNames = BOT_NAMES_LOCAL_FOLLOWERS
    const followedBot = FOLLOWED_BOT
    const path = '/shared/inbox'
    const url = `${origin}${path}`
    const date = new Date().toUTCString()
    let response = null
    let signature = null
    let body = null
    let digest = null
    let activity = null
    let actor = null
    before(async () => {
      actor = await makeActorDefault(username)
      const followed = await as2.import({
        id: formatter.format({ username: followedBot })
      })
      for (const botName of botNames) {
        const botId = formatter.format({ username: botName })
        const bot = await as2.import({ id: botId })
        await actorStorage.addToCollection(followedBot, 'followers', bot)
        await actorStorage.addToCollection(botName, 'following', followed)
      }
      activity = await as2.import({
        type: 'Activity',
        actor: actor.id,
        id: nockFormatDefault({ username, type: 'activity', num: 1 }),
        to: formatter.format({ username: followedBot, collection: 'followers' })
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
    it('should appear in all inboxes', async () => {
      for (const botName of botNames) {
        assert.strictEqual(
          true,
          await actorStorage.isInCollection(
            botName,
            'inbox',
            activity
          )
        )
      }
    })
  })

  describe('can handle an activity to local following collection', async () => {
    const username = REMOTE_ACTOR_5
    const botNames = BOT_NAMES_LOCAL_FOLLOWING
    const followingBot = FOLLOWING_BOT
    const path = '/shared/inbox'
    const url = `${origin}${path}`
    const date = new Date().toUTCString()
    let response = null
    let signature = null
    let body = null
    let digest = null
    let activity = null
    let actor = null
    before(async () => {
      actor = await makeActorDefault(username)
      const following = await as2.import({
        id: formatter.format({ username: followingBot })
      })
      for (const botName of botNames) {
        const botId = formatter.format({ username: botName })
        const bot = await as2.import({ id: botId })
        await actorStorage.addToCollection(followingBot, 'following', bot)
        await actorStorage.addToCollection(botName, 'followers', following)
      }
      activity = await as2.import({
        type: 'Activity',
        actor: actor.id,
        id: nockFormatDefault({ username, type: 'activity', num: 1 }),
        to: formatter.format({
          username: followingBot,
          collection: 'following'
        })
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
    it('should appear in all inboxes', async () => {
      for (const botName of botNames) {
        assert.strictEqual(
          true,
          await actorStorage.isInCollection(
            botName,
            'inbox',
            activity
          )
        )
      }
    })
  })

  describe('can handle an activity to remote following collection', async () => {
    const username = REMOTE_ACTOR_6
    const botNames = BOT_NAMES_REMOTE_FOLLOWING
    const path = '/shared/inbox'
    const url = `${origin}${path}`
    const date = new Date().toUTCString()
    let response = null
    let signature = null
    let body = null
    let digest = null
    let activity = null
    let actor = null
    before(async () => {
      actor = await makeActorDefault(username)
      for (const botName of botNames) {
        const botId = formatter.format({ username: botName })
        addFollowingDefault(username, botId)
        await actorStorage.addToCollection(botName, 'followers', actor)
      }
      activity = await as2.import({
        type: 'Activity',
        actor: actor.id,
        id: nockFormatDefault({ username, type: 'activity', num: 1 }),
        to: nockFormatDefault({ username, collection: 'following' })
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
    it('should appear in all inboxes', async () => {
      for (const botName of botNames) {
        assert.strictEqual(
          true,
          await actorStorage.isInCollection(
            botName,
            'inbox',
            activity
          )
        )
      }
    })
  })

  describe('can handle an activity to remote actor collection', async () => {
    const username = REMOTE_ACTOR_7
    const botNames = BOT_NAMES_REMOTE_COLLECTION
    const path = '/shared/inbox'
    const url = `${origin}${path}`
    const collection = 1
    const date = new Date().toUTCString()
    let response = null
    let signature = null
    let body = null
    let digest = null
    let activity = null
    let actor = null
    before(async () => {
      actor = await makeActorDefault(username)
      for (const botName of botNames) {
        const botId = formatter.format({ username: botName })
        addToCollectionDefault(username, collection, botId)
      }
      activity = await as2.import({
        type: 'Activity',
        actor: actor.id,
        id: nockFormatDefault({ username, type: 'activity', num: 1 }),
        to: nockFormatDefault({ username, type: 'collection', num: collection })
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
    it('should appear in all inboxes', async () => {
      for (const botName of botNames) {
        assert.strictEqual(
          true,
          await actorStorage.isInCollection(
            botName,
            'inbox',
            activity
          )
        )
      }
    })
  })

  describe('rejects an activity with no id', async () => {
    const username = REMOTE_ACTOR_9
    const path = '/shared/inbox'
    const url = `${origin}${path}`
    const date = new Date().toUTCString()
    let response = null
    let body
    let digest
    let signature
    before(async () => {
      const activity = await as2.import({
        type: 'Activity',
        actor: nockFormatDefault({ username })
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
    it('should return a 400 status', async () => {
      assert.strictEqual(response.status, 400)
    })
  })

  describe('can handle a Follow activity with no recipients', async () => {
    const username = REMOTE_ACTOR_10
    const botName = BOT_FOLLOW_NO_RECIPIENTS
    const path = '/shared/inbox'
    const url = `${origin}${path}`
    const date = new Date().toUTCString()
    let response = null
    let signature = null
    let body = null
    let digest = null
    let activity = null
    let actor = null
    before(async () => {
      actor = await makeActorDefault(username)
      activity = await as2.import({
        type: 'Follow',
        id: nockFormatDefault({ username, type: 'follow', num: 1 }),
        actor: actor.id,
        object: formatter.format({ username: botName })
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
    it('should add the actor to followers', async () => {
      assert.strictEqual(
        true,
        await actorStorage.isInCollection(botName, 'followers', actor)
      )
    })
    it('should have an Add in the outbox', async () => {
      let found = false
      for await (const item of actorStorage.items(botName, 'outbox')) {
        const full = await objectStorage.read(item.id)
        if (full.type === 'https://www.w3.org/ns/activitystreams#Add') {
          found = true
          break
        }
      }
      assert.ok(found)
    })
    it('should have an Accept in the outbox', async () => {
      let found = false
      for await (const item of actorStorage.items(botName, 'outbox')) {
        const full = await objectStorage.read(item.id)
        if (full.type === 'https://www.w3.org/ns/activitystreams#Accept') {
          found = true
          break
        }
      }
      assert.ok(found)
    })
  })

  describe('can handle an incoming activity with RFC 9421 signature', async () => {
    const username = REMOTE_ACTOR_11
    const botName = BOT_RFC9421
    const path = '/shared/inbox'
    const url = `${origin}${path}`
    const method = 'POST'
    let response = null
    let body = null
    let contentDigest = null
    let signatureInput = null
    let signature = null
    let activity = null
    before(async () => {
      activity = await as2.import({
        type: 'Activity',
        actor: nockFormatDefault({ username }),
        id: nockFormatDefault({ username, type: 'activity', num: 1 }),
        to: formatter.format({ username: botName })
      })
      body = await activity.write()
      const hash = crypto.createHash('sha256').update(body).digest('base64')
      contentDigest = `sha-256=:${hash}:`
      const keyId = nockFormatDefault({ username, key: true });
      ({ 'signature-input': signatureInput, signature } = await nockMessageSignature({
        method,
        url,
        contentDigest,
        username,
        keyId,
        domain: REMOTE_HOST
      }))
    })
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
      assert.strictEqual(
        true,
        await actorStorage.isInCollection(botName, 'inbox', activity)
      )
    })
  })

  describe('rejects a non-activity', async () => {
    const username = REMOTE_ACTOR_8
    const path = '/shared/inbox'
    const url = `${origin}${path}`
    const date = new Date().toUTCString()
    let response = null
    let note
    let body
    let digest
    let signature
    before(async () => {
      note = await as2.import({
        type: 'Note',
        attributedTo: nockFormatDefault({ username }),
        to: 'as:Public',
        id: nockFormatDefault({ username, type: 'Note', num: 1 })
      })
      body = await note.write()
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
    it('should return a 400 status', async () => {
      assert.strictEqual(response.status, 400)
    })
    it('should advertise Accept-Signature', () => {
      assertAcceptSignature(response, ['@method', '@target-uri', 'content-digest'])
    })
  })

  describe('can handle an incoming activity with extended JSON-LD context URLs', async () => {
    const username = REMOTE_ACTOR_12
    const botName = BOT_EXTENDED_CONTEXT
    const path = '/shared/inbox'
    const url = `${origin}${path}`
    const method = 'POST'
    let response = null
    let body = null
    let contentDigest = null
    let signatureInput = null
    let signature = null
    let activity = null
    before(async () => {
      const actorId = nockFormatDefault({ username })
      const activityId = nockFormatDefault({ username, type: 'activity', num: 1 })
      body = JSON.stringify({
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
        actor: actorId,
        to: formatter.format({ username: botName })
      })
      activity = await as2.import(JSON.parse(body))
      const hash = crypto.createHash('sha256').update(body).digest('base64')
      contentDigest = `sha-256=:${hash}:`
      const keyId = nockFormatDefault({ username, key: true });
      ({ 'signature-input': signatureInput, signature } = await nockMessageSignature({
        method,
        url,
        contentDigest,
        username,
        keyId,
        domain: REMOTE_HOST
      }))
    })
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
      assert.strictEqual(
        true,
        await actorStorage.isInCollection(botName, 'inbox', activity)
      )
    })
  })

  describe('drops a directly addressed activity with blocked-domain content', async () => {
    const username = REMOTE_ACTOR_BLOCKED
    const botName = BOT_BLOCKED
    const path = '/shared/inbox'
    const url = `${origin}${path}`
    const date = new Date().toUTCString()
    let response = null
    let signature = null
    let body = null
    let digest = null
    let activity = null
    before(async () => {
      activity = await as2.import({
        type: 'Activity',
        actor: nockFormatDefault({ username }),
        id: nockFormatDefault({ username, type: 'activity', num: 1 }),
        to: formatter.format({ username: botName }),
        object: 'https://blocked-one.test/notes/1'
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
    it('should not appear in the inbox', async () => {
      assert.strictEqual(
        false,
        await actorStorage.isInCollection(botName, 'inbox', activity)
      )
    })
  })
})
