import { before, after, describe } from 'node:test'
import { makeApp } from '../lib/app.js'
import DoNothingBot from '../lib/bots/donothing.js'
import { noCorsTests } from './utils/cors.js'
import { cleanupRedis, getTestDatabaseUrl, getTestRedisUrl } from './utils/db.js'

describe('static routes', () => {
  const origin = 'https://local.routes-static.test'
  let app

  before(async () => {
    await cleanupRedis(origin)
    app = await makeApp({
      origin,
      databaseUrl: getTestDatabaseUrl(),
      redisUrl: getTestRedisUrl(),
      bots: { corsprofilebot: new DoNothingBot('corsprofilebot') },
      logLevel: 'silent'
    })
    await app.startWorkers()
    await app.initializeNetwork()
  })

  after(async () => {
    await cleanupRedis(origin)
    if (app) await app.cleanup()
  })

  noCorsTests(() => app, () => [
    { path: '/js/ap-components.min.js' },
    { path: '/css/default.css' }
  ])
})
