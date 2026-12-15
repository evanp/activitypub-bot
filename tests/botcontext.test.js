import { describe, it, before, after, beforeEach } from 'node:test'
import assert from 'node:assert'

import {
  nockSetup,
  postInbox,
  resetInbox,
  makeActor,
  makeObject,
  nockFormat,
  getBody
} from '@evanp/activitypub-nock'
import Logger from 'pino'

import { BotContext } from '../lib/botcontext.js'
import { BotDataStorage } from '../lib/storage/botdatastorage.js'
import { ObjectStorage } from '../lib/storage/objectstorage.js'
import { KeyStorage } from '../lib/storage/keystorage.js'
import { UrlFormatter } from '../lib/urlformatter.js'
import { ActivityPubClient } from '../lib/activitypubclient.js'
import { SafeFetcher } from '../lib/safefetcher.js'
import { ActivityDistributor } from '../lib/activitydistributor.js'
import { EndpointCache } from '../lib/storage/endpointcache.js'
import { ActorStorage } from '../lib/storage/actorstorage.js'
import { Transformer } from '../lib/microsyntax.js'
import as2 from '../lib/activitystreams.js'
import { HTTPSignature } from '../lib/httpsignature.js'
import { Digester } from '../lib/digester.js'
import { JobQueue } from '../lib/jobqueue.js'
import { DistributionWorker } from '../lib/worker/distributionworker.js'
import { DeliveryWorker } from '../lib/worker/deliveryworker.js'
import { FanoutWorker } from '../lib/worker/fanoutworker.js'
import { ActivityHandler } from '../lib/activityhandler.js'
import { Authorizer } from '../lib/authorizer.js'
import { DomainBlocker } from '../lib/domainblocker.js'
import DoNothingBot from '../lib/bots/donothing.js'
import OKBot from '../lib/bots/ok.js'
import Bot from '../lib/bot.js'
import { RequestThrottler } from '../lib/requestthrottler.js'
import { RemoteObjectCache } from '../lib/storage/remoteobjectcache.js'
import { SignaturePolicyStorage } from '../lib/storage/signaturepolicystorage.js'

import { createMigratedTestConnection, cleanupTestData } from './utils/db.js'

const AS2_NS = 'https://www.w3.org/ns/activitystreams#'
const LOCAL_HOST = 'local.botcontext.test'
const REMOTE_HOST = 'social.botcontext.test'
const LOCAL_ORIGIN = `https://${LOCAL_HOST}`
const REMOTE_ORIGIN = `https://${REMOTE_HOST}`
const BOT_USERNAME = 'botcontexttest1'
const LOCAL_OK_USERNAME = 'botcontexttestok'
const REMOTE_USER_2 = 'botcontextremote2'
const REMOTE_USER_3 = 'botcontextremote3'
const REMOTE_USER_4 = 'botcontextremote4'
const REMOTE_USER_5 = 'botcontextremote5'
const REMOTE_USER_6 = 'botcontextremote6'
const REMOTE_USER_7 = 'botcontextremote7'
const REMOTE_USER_8 = 'botcontextremote8'
const REMOTE_USER_9 = 'botcontextremote9'
const REMOTE_USER_10 = 'botcontextremote10'
const REMOTE_ACTOR_10 = 'botcontextactor10'
const REMOTE_ACTOR_11 = 'botcontextactor11'

const DUPLICATE_USERNAME = 'botcontextdupe1'
const SYNC_NEVER_SAVED = 'botcontextsync1'
const SYNC_NEVER_FOLLOWER = 'botcontextsyncfollower1'
const SYNC_NEVER_FOLLOWING = 'botcontextsyncfollowing1'
const SYNC_UNCHANGED = 'botcontextsync2'
const SYNC_UNCHANGED_FOLLOWER = 'botcontextsyncfollower2'
const SYNC_UNCHANGED_FOLLOWING = 'botcontextsyncfollowing2'
const SYNC_CHANGED = 'botcontextsync3'
const SYNC_CHANGED_FOLLOWER = 'botcontextsyncfollower3'
const SYNC_CHANGED_FOLLOWING = 'botcontextsyncfollowing3'
const TEST_USERNAMES = [
  BOT_USERNAME,
  LOCAL_OK_USERNAME,
  DUPLICATE_USERNAME,
  'botcontextpendingfollowing',
  'botcontextemptypendingfollowing',
  SYNC_NEVER_SAVED,
  SYNC_UNCHANGED,
  SYNC_CHANGED
]

function makeActorDefault (username, domain = REMOTE_HOST) {
  return makeActor(username, domain)
}

function makeObjectDefault (username, type, num, domain = REMOTE_HOST) {
  return makeObject(username, type, num, domain)
}

function nockFormatDefault (params) {
  return nockFormat(params.domain ? params : { domain: REMOTE_HOST, ...params })
}

describe('BotContext', () => {
  let connection = null
  let botDataStorage = null
  let objectStorage = null
  let keyStorage = null
  let actorStorage = null
  let formatter = null
  let client = null
  let distributor = null
  let context = null
  let actor3 = null
  let actor5 = null
  let actor6 = null
  let note = null
  let transformer = null
  let safeFetcher = null
  let logger = null
  const botName = BOT_USERNAME
  let jobQueue
  let distributionWorker
  let distributionWorkerRun
  let fanoutWorker
  let fanoutWorkerRun
  let deliveryWorker
  let deliveryWorkerRun
  const bots = {
    [BOT_USERNAME]: new DoNothingBot(BOT_USERNAME),
    [LOCAL_OK_USERNAME]: new OKBot(LOCAL_OK_USERNAME),
    [DUPLICATE_USERNAME]: new DoNothingBot(BOT_USERNAME)
  }

  before(async () => {
    logger = Logger({
      level: 'silent'
    })
    formatter = new UrlFormatter(LOCAL_ORIGIN)
    connection = await createMigratedTestConnection()
    await cleanupTestData(connection, {
      usernames: TEST_USERNAMES,
      localDomain: LOCAL_HOST,
      remoteDomains: [REMOTE_HOST]
    })
    botDataStorage = new BotDataStorage(connection)
    objectStorage = new ObjectStorage(connection)
    keyStorage = new KeyStorage(connection, logger)
    actorStorage = new ActorStorage(connection, formatter)
    const signer = new HTTPSignature(logger)
    const digester = new Digester(logger)
    const throttler = new RequestThrottler(connection, logger)
    const remoteObjectCache = new RemoteObjectCache(connection, logger)
    const policyStorage = new SignaturePolicyStorage(connection, logger)
    safeFetcher = new SafeFetcher(new DomainBlocker(null, connection, logger), { allowPrivate: true })
    client = new ActivityPubClient(keyStorage, formatter, signer, digester, logger, throttler, remoteObjectCache, policyStorage, safeFetcher, new DomainBlocker(null, connection, logger))
    jobQueue = new JobQueue(connection, logger)
    const endpointCache = new EndpointCache(connection, logger)
    distributor = new ActivityDistributor(client, formatter, actorStorage, logger, jobQueue, endpointCache, new DomainBlocker(null, connection, logger))
    distributionWorker = new DistributionWorker(jobQueue, logger, { client })
    distributionWorkerRun = distributionWorker.run()
    fanoutWorker = new FanoutWorker(jobQueue, logger, { distributor })
    fanoutWorkerRun = fanoutWorker.run()
    const authz = new Authorizer(actorStorage, formatter, client, new DomainBlocker(null, connection, logger))
    const cache = new RemoteObjectCache(connection, logger)
    const handler = new ActivityHandler(
      actorStorage,
      objectStorage,
      distributor,
      formatter,
      cache,
      authz,
      logger,
      client
    )
    deliveryWorker = new DeliveryWorker(jobQueue, logger, { actorStorage, activityHandler: handler, bots })
    deliveryWorkerRun = deliveryWorker.run()
    transformer = new Transformer(`${LOCAL_ORIGIN}/tag/`, client, safeFetcher, formatter)
    await objectStorage.create(
      await as2.import({
        id: formatter.format({
          username: botName,
          type: 'object',
          nanoid: '_pEWsKke-7lACTdM3J_qd'
        }),
        type: 'Object',
        attributedTo: formatter.format({ username: botName }),
        to: 'https://www.w3.org/ns/activitystreams#Public'
      })
    )
    nockSetup(REMOTE_HOST)
  })
  after(async () => {
    jobQueue.abort()
    fanoutWorker.stop()
    distributionWorker.stop()
    deliveryWorker.stop()
    await Promise.allSettled([fanoutWorkerRun, distributionWorkerRun, deliveryWorkerRun])
    await cleanupTestData(connection, {
      usernames: TEST_USERNAMES,
      localDomain: LOCAL_HOST,
      remoteDomains: [REMOTE_HOST]
    })
    await connection.close()
  })
  beforeEach(async () => {
    resetInbox()
  })
  it('can initialize', async () => {
    try {
      context = new BotContext(
        botName,
        botDataStorage,
        objectStorage,
        actorStorage,
        client,
        distributor,
        formatter,
        transformer,
        logger,
        bots,
        safeFetcher,
        keyStorage
      )
      assert.ok(true)
    } catch (err) {
      assert.ok(false, err)
    }
  })
  it('can get the bot ID', () => {
    assert.strictEqual(context.botId, botName)
  })
  it('can set a value', async () => {
    await context.setData('key1', 'value1')
  })
  it('can get a value', async () => {
    const value = await context.getData('key1')
    assert.equal(value, 'value1')
  })
  it('can delete a value', async () => {
    await context.deleteData('key1')
  })
  it('can return the correct flag for an unset key', async () => {
    const result = await context.hasData('doesnotexist')
    assert.strictEqual(result, false)
  })
  it('can return the correct flag for a set key', async () => {
    await context.setData('setkey', 'value')
    const result = await context.hasData('setkey')
    assert.strictEqual(result, true)
  })
  it('can get a local object', async () => {
    const id = formatter.format({
      username: botName,
      type: 'object',
      nanoid: '_pEWsKke-7lACTdM3J_qd'
    })
    const object = await context.getObject(id)
    assert.ok(object)
    assert.strictEqual(object.id, id)
    assert.strictEqual(
      object.type,
      'https://www.w3.org/ns/activitystreams#Object'
    )
  })
  it('can get a remote object', async () => {
    const id = `${REMOTE_ORIGIN}/user/${REMOTE_USER_2}/object/1`
    const object = await context.getObject(id)
    assert.ok(object)
    assert.strictEqual(object.id, id)
    assert.strictEqual(
      object.type,
      'https://www.w3.org/ns/activitystreams#Object'
    )
  })
  it('can send a note', async () => {
    const actor2 = await makeActorDefault(REMOTE_USER_2)
    await actorStorage.addToCollection(botName, 'followers', actor2)
    let followers = await actorStorage.getCollection(botName, 'followers')
    assert.strictEqual(followers.totalItems, 1)
    const content = 'Hello World'
    const to = followers.id
    note = await context.sendNote(content, { to })
    assert.ok(note)
    assert.strictEqual(note.type, 'https://www.w3.org/ns/activitystreams#Note')
    assert.strictEqual(await note.content.get(), `<p>${content}</p>`)
    const iter = note.attributedTo[Symbol.iterator]()
    const actor = iter.next().value
    assert.strictEqual(actor.id, `${LOCAL_ORIGIN}/user/${BOT_USERNAME}`)
    const iter2 = note.to[Symbol.iterator]()
    const noteTo = iter2.next().value
    assert.strictEqual(noteTo.id, to)
    assert.strictEqual(typeof note.published, 'object')
    assert.strictEqual(typeof note.id, 'string')
    await context.onIdle()
    assert.strictEqual(postInbox[REMOTE_USER_2], 1)
    const outbox = await actorStorage.getCollection(botName, 'outbox')
    assert.strictEqual(outbox.totalItems, 1)
    const inbox = await actorStorage.getCollection(botName, 'inbox')
    assert.strictEqual(inbox.totalItems, 1)
    followers = await actorStorage.getCollection(botName, 'followers')
    assert.strictEqual(followers.totalItems, 1)
  })
  it('can like an object', async () => {
    const id = `${REMOTE_ORIGIN}/user/${REMOTE_USER_2}/object/1`
    const obj = await context.getObject(id)
    const activity = await context.likeObject(obj)
    await context.onIdle()
    assert.strictEqual(postInbox[REMOTE_USER_2], 1)
    const outbox = await actorStorage.getCollection(botName, 'outbox')
    assert.strictEqual(outbox.totalItems, 2)
    const inbox = await actorStorage.getCollection(botName, 'inbox')
    assert.strictEqual(inbox.totalItems, 2)
    const liked = await actorStorage.getCollection(botName, 'liked')
    assert.strictEqual(liked.totalItems, 1)
    assert.ok(Array.from(activity.cc || []).some(recipient =>
      recipient.id === formatter.format({ username: botName, collection: 'followers' })
    ), 'Like must cc the bot\'s followers')
  })
  it('can unlike an object', async () => {
    const id = `${REMOTE_ORIGIN}/user/${REMOTE_USER_2}/object/1`
    const obj = await context.getObject(id)
    await context.unlikeObject(obj)
    await context.onIdle()
    assert.strictEqual(postInbox[REMOTE_USER_2], 1)
    const outbox = await actorStorage.getCollection(botName, 'outbox')
    assert.strictEqual(outbox.totalItems, 3)
    const inbox = await actorStorage.getCollection(botName, 'inbox')
    assert.strictEqual(inbox.totalItems, 3)
    const liked = await actorStorage.getCollection(botName, 'liked')
    assert.strictEqual(liked.totalItems, 0)
  })
  it('can follow an actor', async () => {
    actor3 = await makeActorDefault(REMOTE_USER_3)
    const followActivity = await context.followActor(actor3)
    await context.onIdle()
    assert.strictEqual(postInbox[REMOTE_USER_3], 1)
    const outbox = await actorStorage.getCollection(botName, 'outbox')
    assert.strictEqual(outbox.totalItems, 4)
    const inbox = await actorStorage.getCollection(botName, 'inbox')
    assert.strictEqual(inbox.totalItems, 4)
    const pendingFollowing = await actorStorage.getCollection(
      botName,
      'pendingFollowing'
    )
    assert.strictEqual(pendingFollowing.totalItems, 1)
    assert.ok(await actorStorage.isInCollection(botName, 'pendingFollowing', followActivity))
    assert.ok(!await actorStorage.isInCollection(botName, 'pendingFollowing', actor3))
  })
  it('can unfollow a pending actor', async () => {
    await context.unfollowActor(actor3)
    await context.onIdle()
    assert.strictEqual(postInbox[REMOTE_USER_3], 1)
    const outbox = await actorStorage.getCollection(botName, 'outbox')
    assert.strictEqual(outbox.totalItems, 5)
    const inbox = await actorStorage.getCollection(botName, 'inbox')
    assert.strictEqual(inbox.totalItems, 5)
    const pendingFollowing = await actorStorage.getCollection(
      botName,
      'pendingFollowing'
    )
    assert.strictEqual(pendingFollowing.totalItems, 0)
  })
  it('can unfollow a followed actor', async () => {
    const actor4 = await makeActorDefault(REMOTE_USER_4)
    const followActivity4 = await context.followActor(actor4)
    await context.onIdle()
    await actorStorage.removeFromCollection(botName, 'pendingFollowing', followActivity4)
    await actorStorage.addToCollection(botName, 'following', actor4)
    let following = await actorStorage.getCollection(botName, 'following')
    assert.strictEqual(following.totalItems, 1)
    await context.unfollowActor(actor4)
    await context.onIdle()
    assert.strictEqual(postInbox[REMOTE_USER_4], 2)
    const outbox = await actorStorage.getCollection(botName, 'outbox')
    assert.strictEqual(outbox.totalItems, 7)
    const inbox = await actorStorage.getCollection(botName, 'inbox')
    assert.strictEqual(inbox.totalItems, 7)
    following = await actorStorage.getCollection(botName, 'following')
    assert.strictEqual(following.totalItems, 0)
  })
  it('can block an actor without a relationship', async () => {
    let followers = await actorStorage.getCollection(botName, 'followers')
    assert.strictEqual(followers.totalItems, 1)
    actor5 = await makeActorDefault(REMOTE_USER_5)
    await context.blockActor(actor5)
    await context.onIdle()
    assert.ok(!postInbox[REMOTE_USER_5])
    const outbox = await actorStorage.getCollection(botName, 'outbox')
    assert.strictEqual(outbox.totalItems, 8)
    const inbox = await actorStorage.getCollection(botName, 'inbox')
    assert.strictEqual(inbox.totalItems, 8)
    const blocked = await actorStorage.getCollection(botName, 'blocked')
    assert.strictEqual(blocked.totalItems, 1)
    followers = await actorStorage.getCollection(botName, 'followers')
    assert.strictEqual(followers.totalItems, 1)
  })
  it('can unblock an actor without a relationship', async () => {
    let followers = await actorStorage.getCollection(botName, 'followers')
    assert.strictEqual(followers.totalItems, 1)
    await context.unblockActor(actor5)
    await context.onIdle()
    assert.ok(!postInbox[REMOTE_USER_5])
    const outbox = await actorStorage.getCollection(botName, 'outbox')
    assert.strictEqual(outbox.totalItems, 9)
    const inbox = await actorStorage.getCollection(botName, 'inbox')
    assert.strictEqual(inbox.totalItems, 9)
    const blocked = await actorStorage.getCollection(botName, 'blocked')
    assert.strictEqual(blocked.totalItems, 0)
    followers = await actorStorage.getCollection(botName, 'followers')
    assert.strictEqual(followers.totalItems, 1)
  })
  it('can block an actor with a relationship', async () => {
    actor6 = await makeActorDefault(REMOTE_USER_6)
    let followers = await actorStorage.getCollection(botName, 'followers')
    assert.strictEqual(followers.totalItems, 1)
    await actorStorage.addToCollection(botName, 'following', actor6)
    await actorStorage.addToCollection(botName, 'followers', actor6)
    followers = await actorStorage.getCollection(botName, 'followers')
    assert.strictEqual(followers.totalItems, 2)
    await context.blockActor(actor6)
    await context.onIdle()
    assert.ok(!postInbox[REMOTE_USER_6])
    const outbox = await actorStorage.getCollection(botName, 'outbox')
    assert.strictEqual(outbox.totalItems, 10)
    const inbox = await actorStorage.getCollection(botName, 'inbox')
    assert.strictEqual(inbox.totalItems, 10)
    const blocked = await actorStorage.getCollection(botName, 'blocked')
    assert.strictEqual(blocked.totalItems, 1)
    const following = await actorStorage.getCollection(botName, 'following')
    assert.strictEqual(following.totalItems, 0)
    followers = await actorStorage.getCollection(botName, 'followers')
    assert.strictEqual(followers.totalItems, 1)
  })
  it('can unblock an actor with a former relationship', async () => {
    await context.unblockActor(actor6)
    assert.ok(!postInbox[REMOTE_USER_6])
    const outbox = await actorStorage.getCollection(botName, 'outbox')
    assert.strictEqual(outbox.totalItems, 11)
    const inbox = await actorStorage.getCollection(botName, 'inbox')
    assert.strictEqual(inbox.totalItems, 11)
    const blocked = await actorStorage.getCollection(botName, 'blocked')
    assert.strictEqual(blocked.totalItems, 0)
    const following = await actorStorage.getCollection(botName, 'following')
    assert.strictEqual(following.totalItems, 0)
    const followers = await actorStorage.getCollection(botName, 'followers')
    assert.strictEqual(followers.totalItems, 1)
  })
  it('can update a note', async () => {
    const content = 'Hello World 2'
    await context.updateNote(note, content)
    await context.onIdle()
    assert.strictEqual(postInbox[REMOTE_USER_2], 1)
    const outbox = await actorStorage.getCollection(botName, 'outbox')
    assert.strictEqual(outbox.totalItems, 12)
    const inbox = await actorStorage.getCollection(botName, 'inbox')
    assert.strictEqual(inbox.totalItems, 12)
    const copy = await context.getObject(note.id)
    assert.strictEqual(copy.content.get(), content)
  })
  it('can delete a note', async () => {
    await context.deleteNote(note)
    await context.onIdle()
    assert.strictEqual(postInbox[REMOTE_USER_2], 1)
    const outbox = await actorStorage.getCollection(botName, 'outbox')
    assert.strictEqual(outbox.totalItems, 13)
    const inbox = await actorStorage.getCollection(botName, 'inbox')
    assert.strictEqual(inbox.totalItems, 13)
    const copy = await context.getObject(note.id)
    assert.ok(copy)
    assert.strictEqual(
      copy.type,
      'https://www.w3.org/ns/activitystreams#Tombstone'
    )
    assert.ok(copy.deleted)
    // FIXME: check for formerType when activitystrea.ms supports it
  })
  it('fails when liking an object twice', async () => {
    const id = `${REMOTE_ORIGIN}/user/${REMOTE_USER_2}/object/2`
    const obj = await context.getObject(id)
    await context.likeObject(obj)
    await context.onIdle()
    try {
      await context.likeObject(obj)
      assert.fail('Expected an error')
    } catch (error) {
      assert.ok(true)
    }
  })
  it('fails when unliking an object never seen before', async () => {
    const id = `${REMOTE_ORIGIN}/user/${REMOTE_USER_2}/object/3`
    const obj = await context.getObject(id)
    try {
      await context.unlikeObject(obj)
      assert.fail('Expected an error')
    } catch (error) {
      assert.ok(true)
    }
  })
  it('can send a reply', async () => {
    const actor3 = await makeActorDefault(REMOTE_USER_3)
    const object = await makeObjectDefault(REMOTE_USER_7, 'Note', 1)
    const content = `@${REMOTE_USER_2}@${REMOTE_HOST} hello back`
    const to = [actor3.id, 'as:Public']
    const inReplyTo = object.id
    note = await context.sendNote(content, { to, inReplyTo })
    assert.ok(note)
    assert.strictEqual(note.type, 'https://www.w3.org/ns/activitystreams#Note')
    assert.strictEqual(
      await note.content.get(),
      '<p>' +
        `<a href="${REMOTE_ORIGIN}/profile/${REMOTE_USER_2}">` +
        `@${REMOTE_USER_2}@${REMOTE_HOST}` +
        '</a> hello back</p>'
    )
    const iter = note.attributedTo[Symbol.iterator]()
    const actor = iter.next().value
    assert.strictEqual(actor.id, `${LOCAL_ORIGIN}/user/${BOT_USERNAME}`)
    const iter2 = note.to[Symbol.iterator]()
    const addressee = iter2.next().value
    assert.strictEqual(addressee.id, actor3.id)
    assert.strictEqual(typeof note.published, 'object')
    assert.strictEqual(typeof note.id, 'string')
    const tag = note.tag.first
    assert.strictEqual(
      tag.type,
      'https://www.w3.org/ns/activitystreams#Mention'
    )
    assert.strictEqual(tag.href, `${REMOTE_ORIGIN}/profile/${REMOTE_USER_2}`)
    await context.onIdle()
  })
  it('can send a tag', async () => {
    const content = 'Thank you Sally! #gratitude'
    const to = 'as:Public'
    note = await context.sendNote(content, { to })
    assert.ok(note)
    assert.strictEqual(
      note.content.get(),
      '<p>Thank you Sally! ' +
        `<a href="${LOCAL_ORIGIN}/tag/gratitude">#gratitude</a></p>`
    )
    const tag = note.tag.first
    assert.strictEqual(
      tag.type,
      'https://www.w3.org/ns/activitystreams#Hashtag'
    )
    assert.strictEqual(tag.name.get(), '#gratitude')
  })
  it('can send an url', async () => {
    const content = 'Check out this link: https://example.com'
    const to = 'as:Public'
    note = await context.sendNote(content, { to })
    assert.ok(note)
    assert.strictEqual(
      note.content.get(),
      '<p>Check out this link: ' +
        '<a href="https://example.com">https://example.com</a></p>'
    )
  })
  it('can get an actor ID from a Webfinger ID', async () => {
    const webfinger = `${REMOTE_USER_3}@${REMOTE_HOST}`
    const actorId = await context.toActorId(webfinger)
    assert.ok(actorId)
    assert.strictEqual(typeof actorId, 'string')
    assert.strictEqual(actorId, `${REMOTE_ORIGIN}/user/${REMOTE_USER_3}`)
  })

  it('resolves actor IDs through the injected SafeFetcher', async (t) => {
    t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected global fetch') })
    const fetch = t.mock.method(safeFetcher, 'fetch', async (url, options) => {
      assert.strictEqual(new URL(url).searchParams.get('resource'), 'acct:user@lookup.example')
      assert.ok(options.headers.Accept.includes('application/jrd+json'))
      return Response.json({ links: [{ rel: 'self', type: 'application/activity+json', href: 'https://lookup.example/actor' }] })
    })
    const lookupContext = await context.duplicate(botName)
    assert.strictEqual(await lookupContext.toActorId('user@lookup.example'), 'https://lookup.example/actor')
    assert.strictEqual(fetch.mock.callCount(), 1)
  })

  it('resolves reverse WebFinger metadata through the injected SafeFetcher', async (t) => {
    t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected global fetch') })
    const fetch = t.mock.method(safeFetcher, 'fetch', async (url, options) => {
      assert.strictEqual(url, 'https://lookup.example/actor')
      assert.ok(options.headers.Accept.includes('application/activity+json'))
      return Response.json({
        '@context': 'https://www.w3.org/ns/activitystreams',
        id: url,
        type: 'Person',
        preferredUsername: 'different',
        'https://purl.archive.org/socialweb/webfinger#webfinger': 'acct:user@lookup.example'
      })
    })
    const lookupContext = await context.duplicate(botName)
    assert.strictEqual(await lookupContext.toWebfinger('https://lookup.example/actor'), 'user@lookup.example')
    assert.strictEqual(fetch.mock.callCount(), 1)
  })

  for (const { label, username, domain, resource } of [
    { label: 'non-ASCII username', username: 'zoë', domain: 'lookup.example', resource: 'acct:zo%C3%AB@lookup.example' },
    { label: 'non-ASCII domain', username: 'user', domain: 'café.example', resource: 'acct:user@xn--caf-dma.example' },
    { label: 'non-ASCII username and domain', username: 'zoë', domain: 'café.example', resource: 'acct:zo%C3%AB@xn--caf-dma.example' }
  ]) {
    it(`supports a ${label} in forward discovery`, async (t) => {
      const handle = `${username}@${domain}`
      const actorId = new URL(`/user/${username}`, `https://${domain}`).href
      const fetch = t.mock.method(safeFetcher, 'fetch', async () => Response.json({
        subject: `acct:${handle}`,
        links: [{ rel: 'self', type: 'application/activity+json', href: actorId }]
      }))
      const lookupContext = await context.duplicate(botName)

      assert.strictEqual(await lookupContext.toActorId(handle), actorId)
      assert.strictEqual(fetch.mock.callCount(), 1)
      const requestUrl = new URL(fetch.mock.calls[0].arguments[0])
      assert.strictEqual(requestUrl.origin, new URL(`https://${domain}`).origin)
      assert.strictEqual(requestUrl.pathname, '/.well-known/webfinger')
      assert.strictEqual(requestUrl.searchParams.get('resource'), resource)
    })

    it(`supports a ${label} in reverse discovery`, async (t) => {
      const handle = `${username}@${domain}`
      const actorId = new URL(`/user/${username}`, `https://${domain}`).href
      const fetch = t.mock.method(safeFetcher, 'fetch', async () => Response.json({
        '@context': 'https://www.w3.org/ns/activitystreams',
        id: actorId,
        type: 'Person',
        preferredUsername: username,
        'https://purl.archive.org/socialweb/webfinger#webfinger': `acct:${handle}`
      }))
      const lookupContext = await context.duplicate(botName)

      assert.strictEqual(await lookupContext.toWebfinger(actorId), handle)
      assert.strictEqual(fetch.mock.callCount(), 1)
      assert.strictEqual(fetch.mock.calls[0].arguments[0], actorId)
    })

    it(`supports a ${label} in reverse discovery without WebFinger metadata`, async (t) => {
      const handle = `${username}@${domain}`
      const actorId = new URL(`/user/${username}`, `https://${domain}`).href
      const fetch = t.mock.method(safeFetcher, 'fetch', async () => Response.json({
        '@context': 'https://www.w3.org/ns/activitystreams',
        id: actorId,
        type: 'Person',
        preferredUsername: username
      }))
      const lookupContext = await context.duplicate(botName)

      const discovered = await lookupContext.toWebfinger(actorId)
      assert.strictEqual(fetch.mock.callCount(), 1)
      assert.strictEqual(fetch.mock.calls[0].arguments[0], actorId)
      assert.strictEqual(discovered, handle)
    })
  }

  it('returns null when WebFinger discovery fails', async (t) => {
    t.mock.method(safeFetcher, 'fetch', async () => new Response('', { status: 404 }))
    const lookupContext = await context.duplicate(botName)
    assert.strictEqual(await lookupContext.toActorId('user@lookup.example'), null)
    assert.strictEqual(await lookupContext.toWebfinger('https://lookup.example/actor'), null)
  })

  it('can get a Webfinger ID from an actor ID', async () => {
    const actorId = `${REMOTE_ORIGIN}/user/${REMOTE_USER_4}`
    const webfinger = await context.toWebfinger(actorId)
    assert.ok(webfinger)
    assert.strictEqual(typeof webfinger, 'string')
    assert.strictEqual(webfinger, `${REMOTE_USER_4}@${REMOTE_HOST}`)
  })

  it('can reply to a public note and cc followers', async () => {
    const noteIn = await makeObjectDefault(REMOTE_USER_5, 'Note', 1)
    assert.ok(Array.from(noteIn.to || []).some(recipient => recipient.id === `${AS2_NS}Public`))
    const note = await context.sendReply(`@${REMOTE_USER_5}@${REMOTE_HOST} OK`, noteIn)
    assert.ok(note)
    assert.strictEqual(note.type, AS2_NS + 'Note')
    const actor = note.attributedTo?.first
    assert.strictEqual(actor.id, `${LOCAL_ORIGIN}/user/${BOT_USERNAME}`)
    const recipients = [
      `${REMOTE_ORIGIN}/user/${REMOTE_USER_5}`,
      'https://www.w3.org/ns/activitystreams#Public'
    ]
    for (const addressee in note.to) {
      assert.ok(recipients.includes(addressee.id))
    }
    await context.onIdle()
    assert.strictEqual(postInbox[REMOTE_USER_5], 1)
    const followersId = formatter.format({ username: botName, collection: 'followers' })
    assert.ok(Array.from(note.cc || []).some(recipient => recipient.id === followersId),
      'Reply to a public note must cc the bot\'s followers')
  })

  it('does not add followers when replying to a non-public note', async () => {
    const noteIn = await makeObject(REMOTE_USER_5, 'Note', 777, REMOTE_HOST, {
      to: formatter.format({ username: botName })
    })
    const followersId = formatter.format({ username: botName, collection: 'followers' })
    const recipientIds = object => ['to', 'cc', 'bto', 'bcc', 'audience']
      .flatMap(property => Array.from(object[property] || []).map(recipient => recipient.id))
    assert.ok(!recipientIds(noteIn).includes(`${AS2_NS}Public`))
    assert.ok(!recipientIds(noteIn).includes(followersId))

    const note = await context.sendReply('Private reply', noteIn)
    await context.onIdle()

    assert.strictEqual(note.inReplyTo.first.id, noteIn.id)
    assert.ok(recipientIds(note).includes(`${REMOTE_ORIGIN}/user/${REMOTE_USER_5}`),
      'Reply must address the original author')
    assert.ok(!recipientIds(note).includes(followersId),
      'Reply to a non-public note must not add followers to any recipient field')
    assert.ok(!recipientIds(note).includes(`${AS2_NS}Public`),
      'Reply to a non-public note must not become public')
  })

  for (const isPublic of [true, false]) {
    it(`removes the bot from all addressees when replying to a ${isPublic ? 'public' : 'private'} note`, async () => {
      const botId = formatter.format({ username: botName })
      const properties = ['to', 'cc', 'bto', 'bcc', 'audience']
      const addressing = Object.fromEntries(properties.map(property => [property, [botId]]))
      if (isPublic) addressing.to.push(`${AS2_NS}Public`)
      const original = await makeObject(REMOTE_USER_5, 'Note', isPublic ? 778 : 779, REMOTE_HOST, addressing)
      for (const property of properties) {
        assert.ok(Array.from(original[property] || []).some(recipient => recipient.id === botId),
          `Original must address the bot in ${property}`)
      }

      const reply = await context.sendReply('Reply without self-addressing', original)
      await context.onIdle()

      for (const property of properties) {
        assert.ok(!Array.from(reply[property] || []).some(recipient => recipient.id === botId),
          `Reply must remove the bot from ${property}`)
      }
      assert.ok(Array.from(reply.to || []).some(recipient =>
        recipient.id === `${REMOTE_ORIGIN}/user/${REMOTE_USER_5}`),
      'Reply must still address the original author')
    })
  }

  it('can reply to self', async () => {
    const followers = await actorStorage.getCollection(botName, 'followers')
    const original = await context.sendNote("s'alright?", { to: followers.id })
    const reply = await context.sendReply(`@${BOT_USERNAME}@${LOCAL_HOST} s'alright.`, original)
    assert.ok(reply)
    assert.strictEqual(reply.type, AS2_NS + 'Note')
    const actor = reply.attributedTo?.first
    assert.strictEqual(actor.id, `${LOCAL_ORIGIN}/user/${BOT_USERNAME}`)
    const recipients = [
      `${LOCAL_ORIGIN}/user/${BOT_USERNAME}`,
      followers.id
    ]
    for (const addressee in reply.to) {
      assert.ok(recipients.includes(addressee.id))
    }
    await context.onIdle()
    assert.strictEqual(postInbox[REMOTE_USER_2], 2)
    let found = false
    for await (const item of actorStorage.items(botName, 'inbox')) {
      const full = await objectStorage.read(item.id)
      if (full.object?.first?.id === reply.id) {
        found = true
        break
      }
    }
    assert.ok(found)
  })

  it('does local delivery', async () => {
    const note = await context.sendNote('say OK please',
      { to: `${LOCAL_ORIGIN}/user/${LOCAL_OK_USERNAME}` }
    )
    await context.onIdle()
    assert.ok(note)
    let found = null
    for await (const item of actorStorage.items(LOCAL_OK_USERNAME, 'inbox')) {
      const full = await objectStorage.read(item.id)
      if (full.object?.first?.id === note.id) {
        found = full
        break
      }
    }
    assert.ok(found)
    for await (const item of actorStorage.items(botName, 'inbox')) {
      const full = await objectStorage.read(item.id)
      if (full.object?.first?.inReplyTo?.first?.id === note.id) {
        found = full
        break
      }
    }
    assert.ok(found)
  })

  it('has a working logger', async () => {
    assert.ok(context.logger)
    assert.doesNotThrow(() => context.logger.debug('debug'))
    assert.doesNotThrow(() => context.logger.info('info'))
    assert.doesNotThrow(() => context.logger.warn('warn'))
    assert.doesNotThrow(() => context.logger.error('error'))
  })

  describe('reactions in new content', async () => {
    let note = null
    before(async () => {
      const content = 'Hello World'
      const to = 'https://www.w3.org/ns/activitystreams#Public'
      note = await context.sendNote(content, { to })
    })

    it('has a replies property', async () => {
      const repliesProp = note.get('replies')
      assert.ok(repliesProp)
      const replieses = Array.from(repliesProp)
      assert.strictEqual(replieses.length, 1)
      const replies = replieses[0]
      assert.ok(replies.id)
    })

    it('has a shares property', async () => {
      const sharesProp = note.get('shares')
      assert.ok(sharesProp)
      const shareses = Array.from(sharesProp)
      assert.strictEqual(shareses.length, 1)
      const shares = shareses[0]
      assert.ok(shares.id)
    })

    it('has a likes property', async () => {
      const likesProp = note.get('likes')
      assert.ok(likesProp)
      const likeses = Array.from(likesProp)
      assert.strictEqual(likeses.length, 1)
      const likes = likeses[0]
      assert.ok(likes.id)
    })
  })

  describe('threads in new content', async () => {
    let note = null
    before(async () => {
      const content = 'Hello World'
      const to = 'https://www.w3.org/ns/activitystreams#Public'
      note = await context.sendNote(content, { to })
    })

    it('has a thread property', async () => {
      const threadProp = note.get('https://purl.archive.org/socialweb/thread#thread')
      assert.ok(threadProp)
      const threads = Array.from(threadProp)
      assert.strictEqual(threads.length, 1)
      const thread = threads[0]
      assert.ok(thread.id)
    })

    it('has a context property', async () => {
      const contextProp = note.get('context')
      assert.ok(contextProp)
      const contexts = Array.from(contextProp)
      assert.strictEqual(contexts.length, 1)
      const context = contexts[0]
      assert.ok(context.id)
    })

    it('has an ostatus:conversation property', async () => {
      const conversationProp = note.get('http://ostatus.org/schema/1.0/conversation')
      assert.ok(conversationProp)
      const conversations = Array.from(conversationProp)
      assert.strictEqual(conversations.length, 1)
      const conversation = conversations[0]
      assert.ok(conversation)
    })
  })

  describe('reactions in a reply', async () => {
    let note = null
    before(async () => {
      const noteIn = await makeObjectDefault(REMOTE_USER_8, 'Note', 1)
      const content = `@${REMOTE_USER_8}@${REMOTE_HOST} OK`
      note = await context.sendReply(content, noteIn)
    })

    it('has a replies property', async () => {
      const repliesProp = note.get('replies')
      assert.ok(repliesProp)
      const replieses = Array.from(repliesProp)
      assert.strictEqual(replieses.length, 1)
      const replies = replieses[0]
      assert.ok(replies.id)
    })

    it('has a shares property', async () => {
      const sharesProp = note.get('shares')
      assert.ok(sharesProp)
      const shareses = Array.from(sharesProp)
      assert.strictEqual(shareses.length, 1)
      const shares = shareses[0]
      assert.ok(shares.id)
    })

    it('has a likes property', async () => {
      const likesProp = note.get('likes')
      assert.ok(likesProp)
      const likeses = Array.from(likesProp)
      assert.strictEqual(likeses.length, 1)
      const likes = likeses[0]
      assert.ok(likes.id)
    })
  })

  describe('threads in a reply', async () => {
    let note = null
    let noteIn = null
    before(async () => {
      noteIn = await makeObjectDefault(REMOTE_USER_8, 'Note', 2)
      const content = `@${REMOTE_USER_8}@${REMOTE_HOST} OK`
      note = await context.sendReply(content, noteIn)
    })

    it('has a matching thread property', async () => {
      const propName = 'https://purl.archive.org/socialweb/thread#thread'
      const threadProp = note.get(propName)
      assert.ok(threadProp)
      const threads = Array.from(threadProp)
      assert.strictEqual(threads.length, 1)
      const thread = threads[0]
      assert.ok(thread.id)
      const threadIn = Array.from(noteIn.get(propName))[0]
      assert.strictEqual(thread.id, threadIn.id)
    })

    it('has a matching context property', async () => {
      const propName = 'context'
      const contextProp = note.get(propName)
      assert.ok(contextProp)
      const contexts = Array.from(contextProp)
      assert.strictEqual(contexts.length, 1)
      const context = contexts[0]
      assert.ok(context.id)
      const contextIn = Array.from(noteIn.get(propName))[0]
      assert.strictEqual(context.id, contextIn.id)
    })

    it('has a matching ostatus:conversation property', async () => {
      const propName = 'http://ostatus.org/schema/1.0/conversation'
      const conversationProp = note.get(propName)
      assert.ok(conversationProp)
      const conversations = Array.from(conversationProp)
      assert.strictEqual(conversations.length, 1)
      const conversation = conversations[0]
      assert.ok(conversation)
      const conversationIn = Array.from(noteIn.get(propName))[0]
      assert.strictEqual(context.id, conversationIn.id)
    })
  })

  it('can duplicate', async () => {
    const username = DUPLICATE_USERNAME
    let dupe = null
    dupe = await context.duplicate(username)
    assert.ok(dupe)
    assert.strictEqual(dupe.botId, username)
  })

  it('can announce an object', async () => {
    const username = REMOTE_USER_9
    const type = 'Note'
    const num = 3035

    const id = nockFormatDefault({ username, type, num })

    const obj = await context.getObject(id)
    const activity = await context.announceObject(obj)

    assert.ok(activity)

    assert.strictEqual(activity.type, `${AS2_NS}Announce`)
    assert.strictEqual(activity.object?.first?.id, obj.id)
    assert.strictEqual(typeof activity.summary.get(), 'string')
    assert.strictEqual(typeof activity.summary.get('en'), 'string')
    assert.strictEqual(
      activity.summary.get('en'),
      activity.summary.get()
    )
    assert.strictEqual(
      activity.summary.get('en'),
      `${botName} shared "a(n) ${type}"`
    )

    await context.onIdle()

    assert.strictEqual(postInbox[username], 1)

    let foundInOutbox = false
    for await (const item of actorStorage.items(botName, 'outbox')) {
      if (item.id === activity.id) {
        foundInOutbox = true
        break
      }
    }
    assert.ok(foundInOutbox)

    let foundInInbox = false
    for await (const item of actorStorage.items(botName, 'inbox')) {
      if (item.id === activity.id) {
        foundInInbox = true
        break
      }
    }
    assert.ok(foundInInbox)
  })

  it('can unannounce an object', async () => {
    const username = REMOTE_USER_10
    const type = 'Note'
    const num = 13633

    const id = nockFormatDefault({ username, type, num })

    const obj = await context.getObject(id)
    const activity = await context.announceObject(obj)

    assert.ok(activity)

    const undo = await context.unannounceObject(obj)

    assert.strictEqual(undo.type, `${AS2_NS}Undo`)
    assert.strictEqual(undo.object?.first?.id, activity.id)
    assert.strictEqual(undo.object?.first?.object?.first?.id, obj.id)
    assert.ok(undo.to)
    assert.ok(undo.cc)

    await context.onIdle()

    assert.strictEqual(postInbox[username], 2)

    let foundInOutbox = false
    for await (const item of actorStorage.items(botName, 'outbox')) {
      if (item.id === undo.id) {
        foundInOutbox = true
        break
      }
    }

    assert.ok(foundInOutbox)

    let foundInInbox = false
    for await (const item of actorStorage.items(botName, 'inbox')) {
      if (item.id === undo.id) {
        foundInInbox = true
        break
      }
    }
    assert.ok(foundInInbox)
  })

  it('can do an arbitrary activity', async () => {
    const username = REMOTE_ACTOR_10
    const actorId = nockFormatDefault({ username })

    const activity = await context.doActivity({
      to: actorId,
      type: 'IntransitiveActivity'
    })

    assert.strictEqual(activity.type, `${AS2_NS}IntransitiveActivity`)

    await context.onIdle()

    assert.strictEqual(postInbox[username], 1)

    let foundInOutbox = false
    for await (const item of actorStorage.items(botName, 'outbox')) {
      if (item.id === activity.id) {
        foundInOutbox = true
        break
      }
    }
    assert.ok(foundInOutbox)

    let foundInInbox = false
    for await (const item of actorStorage.items(botName, 'inbox')) {
      if (item.id === activity.id) {
        foundInInbox = true
        break
      }
    }
    assert.ok(foundInInbox)
  })

  it('can follow an actor twice', async () => {
    const actor11 = await makeActorDefault(REMOTE_ACTOR_11)
    await context.followActor(actor11)
    await context.onIdle()
    try {
      await context.followActor(actor11)
      assert.ok(true)
    } catch (err) {
      assert.fail(`Could not double-follow: ${err.message}`)
    }
  })

  it('removes follow activity (not actor) from pendingFollowing when blocking', async () => {
    const REMOTE_ACTOR_12 = 'botcontextactor12'
    const actor12 = await makeActorDefault(REMOTE_ACTOR_12)
    const followActivity = await context.followActor(actor12)
    await context.onIdle()
    assert.ok(await actorStorage.isInCollection(botName, 'pendingFollowing', followActivity))
    await context.blockActor(actor12)
    await context.onIdle()
    assert.ok(!await actorStorage.isInCollection(botName, 'pendingFollowing', followActivity))
    assert.ok(!await actorStorage.isInCollection(botName, 'pendingFollowing', actor12))
  })

  it('can get the followers collection ID', () => {
    const followersId = context.getFollowersId()
    assert.strictEqual(
      followersId,
      formatter.format({ username: botName, collection: 'followers' })
    )
  })

  it('can return true when an actor is a follower', async () => {
    const actor13 = await makeActorDefault('botcontextactor13')
    await actorStorage.addToCollection(botName, 'followers', actor13)
    assert.strictEqual(await context.isFollower(actor13), true)
  })

  it('can return false when an actor is not a follower', async () => {
    const actor14 = await makeActorDefault('botcontextactor14')
    assert.strictEqual(await context.isFollower(actor14), false)
  })

  it('isLocal returns true for a local object id', () => {
    const localId = formatter.format({ username: BOT_USERNAME })
    assert.strictEqual(context.isLocal(localId), true)
  })

  it('isLocal returns false for a remote object id', () => {
    const remoteId = nockFormatDefault({ username: REMOTE_USER_2 })
    assert.strictEqual(context.isLocal(remoteId), false)
  })

  it('isFollowing returns true when actor is in following collection', async () => {
    const actor15 = await makeActorDefault('botcontextactor15')
    await actorStorage.addToCollection(botName, 'following', actor15)
    assert.strictEqual(await context.isFollowing(actor15), true)
  })

  it('isFollowing returns false when actor is not in following collection', async () => {
    const actor16 = await makeActorDefault('botcontextactor16')
    assert.strictEqual(await context.isFollowing(actor16), false)
  })

  it('isPendingFollowing returns true while a Follow of the actor is pending', async () => {
    const actor17 = await makeActorDefault('botcontextactor17')
    await context.followActor(actor17)
    await context.onIdle()
    assert.strictEqual(await context.isPendingFollowing(actor17), true)
  })

  it('isPendingFollowing returns false when no Follow of the actor is pending', async () => {
    const actor18 = await makeActorDefault('botcontextactor18')
    assert.strictEqual(await context.isPendingFollowing(actor18), false)
  })

  it('following() yields actors in the following collection', async () => {
    const actor19 = await makeActorDefault('botcontextactor19')
    const actor20 = await makeActorDefault('botcontextactor20')
    await actorStorage.addToCollection(botName, 'following', actor19)
    await actorStorage.addToCollection(botName, 'following', actor20)

    const seen = new Set()
    for await (const actor of context.following()) {
      seen.add(actor.id)
    }
    assert.ok(seen.has(actor19.id))
    assert.ok(seen.has(actor20.id))
  })

  it('following() yields nothing when the following collection is empty', async () => {
    const emptyBotName = 'botcontextemptyfollowing'
    const emptyContext = new BotContext(
      emptyBotName,
      botDataStorage,
      objectStorage,
      actorStorage,
      client,
      distributor,
      formatter,
      transformer,
      logger,
      bots,
      safeFetcher,
      keyStorage
    )
    let count = 0
    for await (const _ of emptyContext.following()) {
      count++
    }
    assert.strictEqual(count, 0)
  })

  it('followers() yields actors in the followers collection', async () => {
    const actor21 = await makeActorDefault('botcontextactor21')
    const actor22 = await makeActorDefault('botcontextactor22')
    await actorStorage.addToCollection(botName, 'followers', actor21)
    await actorStorage.addToCollection(botName, 'followers', actor22)

    const seen = new Set()
    for await (const actor of context.followers()) {
      seen.add(actor.id)
    }
    assert.ok(seen.has(actor21.id))
    assert.ok(seen.has(actor22.id))
  })

  it('followers() yields nothing when the followers collection is empty', async () => {
    const emptyBotName = 'botcontextemptyfollowers'
    const emptyContext = new BotContext(
      emptyBotName,
      botDataStorage,
      objectStorage,
      actorStorage,
      client,
      distributor,
      formatter,
      transformer,
      logger,
      bots,
      safeFetcher,
      keyStorage
    )
    let count = 0
    for await (const _ of emptyContext.followers()) {
      count++
    }
    assert.strictEqual(count, 0)
  })

  it('addFollowingUnsafe puts the actor in the following collection', async () => {
    const actor = await makeActorDefault(REMOTE_USER_7)
    await context.addFollowingUnsafe(actor)
    const isFollowing = await actorStorage.isInCollection(
      botName, 'following', actor
    )
    assert.strictEqual(isFollowing, true)
  })

  it('fanoutPublic invokes onPublic on registered bots with the given activity', async () => {
    const calls = []
    const spyBotName = 'botcontextfanoutspy'
    bots[spyBotName] = {
      id: formatter.format({ username: spyBotName }),
      username: spyBotName,
      onPublic: async (activity) => {
        calls.push(activity)
      }
    }

    const activity = await as2.import({
      id: `${REMOTE_ORIGIN}/activities/fanout-spy-1`,
      type: 'Announce',
      actor: `${REMOTE_ORIGIN}/user/${REMOTE_USER_7}`,
      object: `${REMOTE_ORIGIN}/user/${REMOTE_USER_7}/note/1`,
      to: `${REMOTE_ORIGIN}/user/${REMOTE_USER_7}/followers`
    })

    await context.fanoutPublic(activity)

    assert.strictEqual(
      calls.length,
      1,
      'spy bot onPublic should have been called exactly once'
    )
    const receivedId = calls[0].id?.first?.id ?? calls[0].id
    const expectedId = activity.id?.first?.id ?? activity.id
    assert.strictEqual(receivedId, expectedId)
  })

  it('removeFollowingUnsafe takes the actor out of the following collection', async () => {
    const actor = await makeActorDefault(REMOTE_USER_8)
    await actorStorage.addToCollection(botName, 'following', actor)
    assert.strictEqual(
      await actorStorage.isInCollection(botName, 'following', actor),
      true,
      'precondition: actor should be in following before removal'
    )

    await context.removeFollowingUnsafe(actor)

    assert.strictEqual(
      await actorStorage.isInCollection(botName, 'following', actor),
      false,
      'actor should no longer be in the bot\'s following collection'
    )
  })

  it('embeds the Note in the delivered Create activity', async () => {
    const username = 'botcontextembeddednote1'
    const recipient = await makeActorDefault(username)
    const note = await context.sendNote('A note for embedding', { to: recipient.id })
    await context.onIdle()
    assert.strictEqual(postInbox[username], 1)
    const raw = getBody(recipient.inbox.first.id)
    assert.ok(raw, 'Expected a Create delivered to the recipient inbox')
    const body = JSON.parse(raw)
    assert.strictEqual(body.type, 'Create')
    assert.strictEqual(typeof body.object, 'object', 'Create must embed the Note')
    assert.ok(body.object)
    assert.strictEqual(body.object.id, note.id)
    assert.strictEqual(body.object.type, 'Note')
    assert.strictEqual(body.object.content, '<p>A note for embedding</p>')
    assert.strictEqual(body.object.attributedTo, context.botActorId)
    assert.ok([body.object.to].flat().includes(recipient.id), 'Note must address the recipient')
  })

  it('embeds the updated Note in the delivered Update activity', async () => {
    const username = 'botcontextembeddedupdate1'
    const recipient = await makeActorDefault(username)
    const note = await context.sendNote('Original note content', { to: recipient.id })
    await context.onIdle()
    assert.strictEqual(postInbox[username], 1)
    await context.updateNote(note, 'Updated note content')
    await context.onIdle()
    assert.strictEqual(postInbox[username], 2)
    const raw = getBody(recipient.inbox.first.id)
    assert.ok(raw, 'Expected an Update delivered to the recipient inbox')
    const body = JSON.parse(raw)
    assert.strictEqual(body.type, 'Update')
    assert.strictEqual(typeof body.object, 'object', 'Update must embed the updated Note')
    assert.ok(body.object)
    assert.strictEqual(body.object.id, note.id)
    assert.strictEqual(body.object.type, 'Note')
    assert.strictEqual(body.object.content, 'Updated note content')
    assert.strictEqual(body.object.attributedTo, context.botActorId)
    assert.ok([body.object.to].flat().includes(recipient.id), 'Note must address the recipient')
  })

  it('embeds the Tombstone in the delivered Delete activity', async () => {
    const username = 'botcontextembeddeddelete1'
    const recipient = await makeActorDefault(username)
    const note = await context.sendNote('A note to delete', { to: recipient.id })
    await context.onIdle()
    assert.strictEqual(postInbox[username], 1)
    await context.deleteNote(note)
    await context.onIdle()
    assert.strictEqual(postInbox[username], 2)
    const raw = getBody(recipient.inbox.first.id)
    assert.ok(raw, 'Expected a Delete delivered to the recipient inbox')
    const body = JSON.parse(raw)
    assert.strictEqual(body.type, 'Delete')
    assert.strictEqual(typeof body.object, 'object', 'Delete must embed the Tombstone')
    assert.ok(body.object)
    assert.strictEqual(body.object.id, note.id)
    assert.strictEqual(body.object.type, 'Tombstone')
    assert.strictEqual(body.object.formerType, 'Note')
    assert.strictEqual(typeof body.object.deleted, 'string')
    assert.ok(Number.isFinite(Date.parse(body.object.deleted)), 'Tombstone must have a valid deletion timestamp')
    assert.strictEqual(body.object.attributedTo, context.botActorId)
    assert.ok([body.object.to].flat().includes(recipient.id), 'Tombstone must address the recipient')
  })

  it('references the target actor by URI in the delivered Undo Follow', async () => {
    const username = 'botcontextundofollowuri1'
    const actor = await makeActorDefault(username)
    const follow = await context.followActor(actor)
    await context.onIdle()
    assert.strictEqual(postInbox[username], 1)
    await context.unfollowActor(actor)
    await context.onIdle()
    assert.strictEqual(postInbox[username], 2)
    const raw = getBody(actor.inbox.first.id)
    assert.ok(raw, 'Expected an Undo delivered to the followed actor inbox')
    const body = JSON.parse(raw)
    assert.strictEqual(body.type, 'Undo')
    assert.strictEqual(body.actor, context.botActorId)
    assert.strictEqual(body.object.id, follow.id)
    assert.strictEqual(body.object.type, 'Follow')
    assert.strictEqual(body.object.object, actor.id,
      'Undone Follow must reference the target actor by URI')
  })

  it('references the target Note by URI in the delivered Undo Announce', async () => {
    const username = 'botcontextundoannounceuri1'
    const owner = await makeActorDefault(username)
    const note = await makeObjectDefault(username, 'Note', 1)
    const announce = await context.announceObject(note)
    await context.onIdle()
    assert.strictEqual(postInbox[username], 1)
    await context.unannounceObject(note)
    await context.onIdle()
    assert.strictEqual(postInbox[username], 2)
    const raw = getBody(owner.inbox.first.id)
    assert.ok(raw, 'Expected an Undo delivered to the announced Note owner inbox')
    const body = JSON.parse(raw)
    assert.strictEqual(body.type, 'Undo')
    assert.strictEqual(body.actor, context.botActorId)
    assert.strictEqual(body.object.id, announce.id)
    assert.strictEqual(body.object.type, 'Announce')
    assert.strictEqual(body.object.object, note.id,
      'Undone Announce must reference the target Note by URI')
  })

  it('sends actor as a string URI in outgoing activities', async () => {
    const username = 'botcontextstringactor1'
    const actor = await makeActorDefault(username)
    await context.followActor(actor)
    await context.onIdle()
    assert.strictEqual(postInbox[username], 1)
    const inbox = `${REMOTE_ORIGIN}/user/${username}/inbox`
    const raw = getBody(inbox)
    assert.ok(raw, 'expected a request body captured for the remote inbox')
    const body = JSON.parse(raw)
    assert.strictEqual(
      typeof body.actor,
      'string',
      `actor should be a string URI, got ${typeof body.actor}: ${JSON.stringify(body.actor)}`
    )
    assert.strictEqual(body.actor, formatter.format({ username: BOT_USERNAME }))
  })

  it('pendingFollowing() yields activities in the pendingFollowing collection', async () => {
    const pendingBotName = 'botcontextpendingfollowing'
    const pendingContext = new BotContext(
      pendingBotName,
      botDataStorage,
      objectStorage,
      actorStorage,
      client,
      distributor,
      formatter,
      transformer,
      logger,
      bots,
      safeFetcher,
      keyStorage
    )
    const followA = { id: `${formatter.format({ username: pendingBotName })}/follow/pendinggen-a` }
    const followB = { id: `${formatter.format({ username: pendingBotName })}/follow/pendinggen-b` }
    await actorStorage.addToCollection(pendingBotName, 'pendingFollowing', followA)
    await actorStorage.addToCollection(pendingBotName, 'pendingFollowing', followB)

    const seen = new Set()
    for await (const activity of pendingContext.pendingFollowing()) {
      seen.add(activity.id)
    }
    assert.ok(seen.has(followA.id))
    assert.ok(seen.has(followB.id))
  })

  it('pendingFollowing() yields nothing when the pendingFollowing collection is empty', async () => {
    const emptyBotName = 'botcontextemptypendingfollowing'
    const emptyContext = new BotContext(
      emptyBotName,
      botDataStorage,
      objectStorage,
      actorStorage,
      client,
      distributor,
      formatter,
      transformer,
      logger,
      bots,
      safeFetcher,
      keyStorage
    )
    let count = 0
    for await (const _ of emptyContext.pendingFollowing()) {
      count++
    }
    assert.strictEqual(count, 0)
  })

  for (const prefix of ['', 'acct:']) {
    it(`toActorId resolves a local ${prefix || 'bare'} WebFinger address without an HTTP fetch`, async (t) => {
      const fetch = t.mock.method(safeFetcher, 'fetch', async () => {
        throw new Error('Unexpected HTTP fetch for a local WebFinger address')
      })
      const localContext = await context.duplicate(botName)
      const webfinger = `${prefix}${BOT_USERNAME}@${LOCAL_HOST}`
      const actorId = await localContext.toActorId(webfinger)
      assert.strictEqual(actorId, `${LOCAL_ORIGIN}/user/${BOT_USERNAME}`)
      assert.strictEqual(fetch.mock.callCount(), 0)
    })
  }

  describe('getLastActivity', async () => {
    let obj = null

    before(async () => {
      obj = await makeObjectDefault('botcontextlastactivity', 'Note', 1)
    })

    it('returns null when the bot has not done that activity on the object', async () => {
      const result = await context.getLastActivity('Announce', obj)
      assert.strictEqual(result, null)
    })

    it('returns the activity id after the bot announces the object', async () => {
      const announce = await context.announceObject(obj)
      await context.onIdle()
      const result = await context.getLastActivity('Announce', obj)
      assert.strictEqual(typeof result, 'string')
      assert.strictEqual(result, announce.id)
    })

    it('returns null for a different activity type on the same object', async () => {
      const result = await context.getLastActivity('Like', obj)
      assert.strictEqual(result, null)
    })
  })

  describe('syncProfile', () => {
    const toArray = (value) => {
      if (value === undefined || value === null) return []
      return Array.isArray(value) ? value : [value]
    }

    const profileProperties = (bot) => ({
      fullname: bot.fullname,
      description: bot.description,
      icon: bot.icon,
      image: bot.image,
      type: bot.type
    })

    const makeSyncContext = (username) => new BotContext(
      username,
      botDataStorage,
      objectStorage,
      actorStorage,
      client,
      distributor,
      formatter,
      transformer,
      logger,
      bots,
      safeFetcher,
      keyStorage
    )

    const addAudience = async (username, followerUsername, followingUsername) => {
      await actorStorage.addToCollection(username, 'followers', await makeActorDefault(followerUsername))
      await actorStorage.addToCollection(username, 'following', await makeActorDefault(followingUsername))
    }

    const assertUpdateDelivered = (username, followerUsername, followingUsername, bot) => {
      for (const [role, remote] of [['follower', followerUsername], ['following', followingUsername]]) {
        assert.strictEqual(
          postInbox[remote],
          1,
          `expected one inbox delivery to ${role} ${remote}`
        )
        const inbox = `${REMOTE_ORIGIN}/user/${remote}/inbox`
        const raw = getBody(inbox)
        assert.ok(raw, `expected a body captured for the ${role} inbox`)
        const body = JSON.parse(raw)
        assert.strictEqual(body.type, 'Update')
        assert.strictEqual(body.actor, formatter.format({ username }))
        assert.strictEqual(body.object.id, formatter.format({ username }))
        assert.strictEqual(typeof body.object.url, 'string')
        assert.strictEqual(body.object.url, formatter.format({ username, type: 'profile' }))
        assert.strictEqual(body.object.type, bot.type)
        assert.strictEqual(body.object.name, bot.fullname)
        assert.strictEqual(body.object.summary, bot.description)
        assert.ok(
          toArray(body.to).includes(formatter.format({ username, collection: 'followers' })),
          'Update must be addressed to the bot\'s followers'
        )
        assert.ok(
          toArray(body.to).includes(formatter.format({ username, collection: 'following' })),
          'Update must be addressed to the bot\'s following'
        )
        assert.ok(
          toArray(body.to).includes('as:Public'),
          'Update must be addressed to the public collection'
        )
      }
    }

    const assertNothingDelivered = (followerUsername, followingUsername) => {
      for (const remote of [followerUsername, followingUsername]) {
        assert.ok(
          !postInbox[remote],
          `expected no inbox delivery to ${remote}`
        )
      }
    }

    it('saves the fingerprint and sends an Update when none has been saved', async () => {
      const username = SYNC_NEVER_SAVED
      const bot = new Bot(username, {
        fullname: 'Never Saved Bot',
        description: 'A bot whose profile has never been fingerprinted.'
      })
      await addAudience(username, SYNC_NEVER_FOLLOWER, SYNC_NEVER_FOLLOWING)

      const syncContext = makeSyncContext(username)
      assert.strictEqual(
        await actorStorage.hasProfileChanged(username, profileProperties(bot)),
        true,
        'precondition: no fingerprint should exist yet'
      )

      await syncContext.syncProfile(bot)
      await syncContext.onIdle()

      assert.strictEqual(
        await actorStorage.hasProfileChanged(username, profileProperties(bot)),
        false,
        'syncProfile should save the fingerprint'
      )
      assertUpdateDelivered(username, SYNC_NEVER_FOLLOWER, SYNC_NEVER_FOLLOWING, bot)
      const outbox = await actorStorage.getCollection(username, 'outbox')
      assert.strictEqual(outbox.totalItems, 1)
    })

    it('saves no new fingerprint and sends no Update when the profile is unchanged', async () => {
      const username = SYNC_UNCHANGED
      const bot = new Bot(username, {
        fullname: 'Unchanged Bot',
        description: 'A bot whose profile never changes.'
      })
      await addAudience(username, SYNC_UNCHANGED_FOLLOWER, SYNC_UNCHANGED_FOLLOWING)
      await actorStorage.saveProfileFingerprint(username, profileProperties(bot))

      const syncContext = makeSyncContext(username)
      assert.strictEqual(
        await actorStorage.hasProfileChanged(username, profileProperties(bot)),
        false,
        'precondition: the fingerprint should already match'
      )

      await syncContext.syncProfile(bot)
      await syncContext.onIdle()

      assert.strictEqual(
        await actorStorage.hasProfileChanged(username, profileProperties(bot)),
        false,
        'syncProfile should leave the fingerprint unchanged'
      )
      assertNothingDelivered(SYNC_UNCHANGED_FOLLOWER, SYNC_UNCHANGED_FOLLOWING)
      const outbox = await actorStorage.getCollection(username, 'outbox')
      assert.strictEqual(outbox.totalItems, 0)
    })

    it('saves the new fingerprint and sends an Update when the profile has changed', async () => {
      const username = SYNC_CHANGED
      const oldProperties = {
        fullname: 'Changed Bot',
        description: 'A bot whose profile will change.',
        icon: null,
        image: null,
        type: 'Service'
      }
      const bot = new Bot(username, {
        fullname: 'Changed Bot',
        description: 'A bot whose description has changed.',
        icon: new URL('file:///tmp/botcontext-sync-icon.png')
      })
      await addAudience(username, SYNC_CHANGED_FOLLOWER, SYNC_CHANGED_FOLLOWING)
      await actorStorage.saveProfileFingerprint(username, oldProperties)

      const syncContext = makeSyncContext(username)
      assert.strictEqual(
        await actorStorage.hasProfileChanged(username, profileProperties(bot)),
        true,
        'precondition: the fingerprint should differ from the bot profile'
      )

      await syncContext.syncProfile(bot)
      await syncContext.onIdle()

      assert.strictEqual(
        await actorStorage.hasProfileChanged(username, profileProperties(bot)),
        false,
        'syncProfile should record the new fingerprint'
      )
      assertUpdateDelivered(username, SYNC_CHANGED_FOLLOWER, SYNC_CHANGED_FOLLOWING, bot)
      const outbox = await actorStorage.getCollection(username, 'outbox')
      assert.strictEqual(outbox.totalItems, 1)
    })
  })

  describe('content language', () => {
    for (const method of ['sendNote', 'sendReply']) {
      for (const language of [undefined, 'fr', 'fr-CA']) {
        it(`${method} always emits content and emits contentMap only for ${language ?? 'no language'}`, async () => {
          const content = `@${REMOTE_USER_5}@${REMOTE_HOST} Bonjour`
          let sent
          if (method === 'sendNote') {
            sent = await context.sendNote(content, {
              to: `${REMOTE_ORIGIN}/user/${REMOTE_USER_5}`,
              ...(language === undefined ? {} : { language })
            })
          } else {
            const original = await makeObjectDefault(REMOTE_USER_5, 'Note', 1)
            sent = language === undefined
              ? await context.sendReply(content, original)
              : await context.sendReply(content, original, language)
            assert.strictEqual(sent.inReplyTo.first.id, original.id)
          }
          await context.onIdle()
          for (const object of [sent, await objectStorage.read(sent.id)]) {
            const exported = await object.export()
            assert.strictEqual(typeof exported.content, 'string')
            assert.ok(exported.content.includes('<a href='), 'content must contain the rendered mention')
            assert.ok(exported.content.includes('Bonjour'))
            if (language === undefined) {
              assert.strictEqual(exported.contentMap, undefined)
            } else {
              assert.deepStrictEqual(exported.contentMap, { [language.toLowerCase()]: exported.content })
            }
          }
        })
      }
    }
  })
})
