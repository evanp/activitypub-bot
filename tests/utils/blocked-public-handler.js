import assert from 'node:assert'
import request from 'supertest'
import { nockFormat, nockSignature } from '@evanp/activitypub-nock'

import as2 from '../../lib/activitystreams.js'
import EventLoggingBot from '../fixtures/eventloggingbot.js'
import { makeDigest } from './digest.js'

export async function assertNonBlockingPublicDelivery (t, app, { path, botName, username, domain }) {
  const { actorStorage, bots, connection, formatter, origin } = app.locals
  const entered = Promise.withResolvers()
  const release = Promise.withResolvers()
  class BlockingBot extends EventLoggingBot {
    async onPublic (activity) {
      entered.resolve(activity.id)
      await release.promise
      await super.onPublic(activity)
    }
  }

  const bot = new BlockingBot(`${botName}slow`)
  await bot.initialize(await bots[botName]._context.duplicate(bot.username))
  bots[bot.username] = bot
  t.after(() => {
    release.resolve()
    delete bots[bot.username]
  })

  const activity = await as2.import({
    type: 'Activity',
    actor: nockFormat({ username, domain }),
    id: nockFormat({ username, domain, type: 'activity', num: 2 }),
    to: ['as:Public', formatter.format({ username: botName })]
  })
  const body = await activity.write()
  const digest = makeDigest(body)
  const date = new Date().toUTCString()
  const signature = await nockSignature({
    method: 'POST', username, domain, url: `${origin}${path}`, digest, date
  })
  const response = await request(app)
    .post(path)
    .send(body)
    .set('Signature', signature)
    .set('Date', date)
    .set('Host', new URL(origin).host)
    .set('Digest', digest)
    .set('Content-Type', 'application/activity+json')
    .timeout({ response: 5000 })

  assert.strictEqual(response.status, 202)
  assert.strictEqual(await entered.promise, activity.id)
  assert.strictEqual(bot.publics.size, 0)
  const [jobs] = await connection.query(
    'SELECT payload FROM job WHERE queue_id = ? AND claimed_by IS NOT NULL',
    { replacements: ['deliverpublic'] }
  )
  assert.ok(jobs.some(({ payload }) => {
    const job = JSON.parse(payload)
    return job.botKey === bot.username && job.activity.id === activity.id
  }), 'Expected a claimed delivery job for the blocked public handler')

  release.resolve()
  await app.onIdle()
  assert.ok(bot.publics.has(activity.id))
  assert.ok(await actorStorage.isInCollection(botName, 'inbox', activity))
}
