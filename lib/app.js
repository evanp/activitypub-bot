import http from 'node:http'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import v8 from 'node:v8'

import { Sequelize } from 'sequelize'
import express from 'express'
import Logger from 'pino'
import HTTPLogger from 'pino-http'
import { RedisStore } from 'rate-limit-redis'
import { createClient } from 'redis'
import { rateLimit } from 'express-rate-limit'

import { ActivityDistributor } from './activitydistributor.js'
import { ActivityPubClient } from './activitypubclient.js'
import { ActivityPubClientError } from './errors/activitypubclienterror.js'
import { ActorStorage } from './storage/actorstorage.js'
import { BotDataStorage } from './storage/botdatastorage.js'
import { KeyStorage } from './storage/keystorage.js'
import { ObjectStorage } from './storage/objectstorage.js'
import { UrlFormatter } from './urlformatter.js'
import { HTTPSignature } from './httpsignature.js'
import { Authorizer } from './authorizer.js'
import { RemoteKeyStorage } from './storage/remotekeystorage.js'
import { ActivityHandler } from './activityhandler.js'
import serverRouter from './routes/server.js'
import userRouter from './routes/user.js'
import objectRouter from './routes/object.js'
import collectionRouter from './routes/collection.js'
import inboxRouter from './routes/inbox.js'
import healthRouter from './routes/health.js'
import webfingerRouter from './routes/webfinger.js'
import sharedInboxRouter from './routes/sharedinbox.js'
import profileRouter from './routes/profile.js'
import proxyRouter from './routes/proxy.js'
import nodeinfoRouter from './routes/nodeinfo.js'
import robotsTxtRouter from './routes/robotstxt.js'
import faviconRouter from './routes/favicon.js'
import staticRouter from './routes/static.js'
import { BotContext } from './botcontext.js'
import { Transformer } from './microsyntax.js'
import { HTTPSignatureAuthenticator } from './httpsignatureauthenticator.js'
import { Digester } from './digester.js'
import { runMigrations } from './migrations/index.js'
import { ActivityDeliverer } from './activitydeliverer.js'
import { JobQueue } from './jobqueue.js'
import { JobReaper } from './jobreaper.js'
import { DeliveryWorker } from './worker/deliveryworker.js'
import { DistributionWorker } from './worker/distributionworker.js'
import { RequestThrottler } from '../lib/requestthrottler.js'
import DoNothingBot from './bots/donothing.js'
import { FanoutWorker } from './worker/fanoutworker.js'
import { IntakeWorker } from './worker/intakeworker.js'
import { RemoteObjectCache } from './storage/remoteobjectcache.js'
import { SignaturePolicyStorage } from './storage/signaturepolicystorage.js'
import { SafeFetcher } from './safefetcher.js'
import { EndpointCache } from './storage/endpointcache.js'
import { ServerStats } from './serverstats.js'
import { DomainBlocker } from './domainblocker.js'
import { FanoutPublicWorker } from './worker/fanoutpublicworker.js'
import { DeliverPublicWorker } from './worker/deliverpublicworker.js'

const currentDir = dirname(fileURLToPath(import.meta.url))
const DEFAULT_INDEX_FILENAME = resolve(currentDir, '..', 'web', 'index.html')
const DEFAULT_PROFILE_FILENAME = resolve(currentDir, '..', 'web', 'profile.html')
const UUID_REGEXP = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function createWorkers (logger, count, WorkerClass, ...args) {
  const workers = Array.from({ length: count }, () => new WorkerClass(...args))
  const runs = workers.map(w => w.run().catch(err => logger.error({ err }, `unexpected error in ${WorkerClass.name}`)))
  return { workers, runs }
}

export async function makeApp ({ databaseUrl, origin, bots, logLevel = 'silent', deliveryWorkerCount = 2, distributionWorkerCount = 8, fanoutWorkerCount = 4, intakeWorkerCount = 2, indexFileName = DEFAULT_INDEX_FILENAME, profileFileName = DEFAULT_PROFILE_FILENAME, allowPrivateNetworkRequests = false, redisUrl, trustProxy, domainBlockFileName, fanoutPublicWorkerCount = 1, deliverPublicWorkerCount = 2 }) {
  // normalize the origin, including Unicode -> punycode
  origin = (new URL(origin)).origin
  const logger = Logger({
    level: logLevel
  })
  logger.debug('Logger initialized')
  const memoryStatus = (message = 'memory', level = 'debug') => {
    const mem = process.memoryUsage()
    const heap = v8.getHeapStatistics()
    logger[level]({
      rss: mem.rss,
      heapUsed: mem.heapUsed,
      heapTotal: mem.heapTotal,
      external: mem.external,
      arrayBuffers: mem.arrayBuffers,
      heapSizeLimit: heap.heap_size_limit
    }, message)
  }
  memoryStatus('makeApp started')
  const connection = databaseUrl === 'sqlite::memory:' || databaseUrl === 'sqlite::memory'
    ? new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false })
    : new Sequelize(databaseUrl, { logging: false })
  await runMigrations(connection)
  const formatter = new UrlFormatter(origin)
  const signer = new HTTPSignature(logger)
  const digester = new Digester(logger)
  const domainBlocker = new DomainBlocker(domainBlockFileName, connection, logger)
  await domainBlocker.initialize()
  const actorStorage = new ActorStorage(connection, formatter)
  const botDataStorage = new BotDataStorage(connection)
  const keyStorage = new KeyStorage(connection, logger)
  const objectStorage = new ObjectStorage(connection)
  const throttler = new RequestThrottler(connection, logger)
  const remoteObjectCache = new RemoteObjectCache(connection, logger)
  const policyStore = new SignaturePolicyStorage(connection, logger)
  const fetcher = new SafeFetcher(domainBlocker, { allowPrivate: allowPrivateNetworkRequests })
  const client = new ActivityPubClient(keyStorage, formatter, signer, digester, logger, throttler, remoteObjectCache, policyStore, fetcher, domainBlocker)
  const remoteKeyStorage = new RemoteKeyStorage(client, connection, logger)
  const signature = new HTTPSignatureAuthenticator(remoteKeyStorage, signer, digester, logger)
  const jobQueue = new JobQueue(connection, logger)
  const endpointCache = new EndpointCache(connection, logger)
  const distributor = new ActivityDistributor(
    client,
    formatter,
    actorStorage,
    logger,
    jobQueue,
    endpointCache,
    domainBlocker
  )
  const authorizer = new Authorizer(actorStorage, formatter, client, domainBlocker)
  const activityHandler = new ActivityHandler(
    actorStorage,
    objectStorage,
    distributor,
    formatter,
    remoteObjectCache,
    authorizer,
    logger,
    client
  )
  const deliverer = new ActivityDeliverer(
    actorStorage,
    formatter,
    logger,
    client,
    jobQueue
  )
  const stats = new ServerStats(keyStorage, actorStorage, formatter.hostname, connection)
  // TODO: Make an endpoint for tagged objects
  const transformer = new Transformer(
    origin + '/tag/', client, fetcher, formatter
  )

  let redisClient

  if (redisUrl) {
    redisClient = createClient({ url: redisUrl })
    await redisClient.connect()
  }

  memoryStatus('services initialized')

  for (const key in bots) {
    const bot = bots[key]
    const context = new BotContext(
      key,
      botDataStorage,
      objectStorage,
      actorStorage,
      client,
      distributor,
      formatter,
      transformer,
      logger,
      bots,
      fetcher,
      keyStorage,
      deliverer
    )
    await bot.initialize(context)
    if (key !== '*') {
      await context.syncProfile(bot)
    }
  }

  // Special server bot

  const domain = URL.parse(origin).hostname
  bots[domain] = new DoNothingBot(domain, {
    fullname: domain,
    checkSignature: false
  })
  const domainContext = new BotContext(
    domain,
    botDataStorage,
    objectStorage,
    actorStorage,
    client,
    distributor,
    formatter,
    transformer,
    logger,
    bots,
    fetcher,
    keyStorage,
    deliverer
  )
  await bots[domain].initialize(domainContext)
  await domainContext.syncProfile(bots[domain])

  memoryStatus('bots initialized')

  const memInterval = setInterval(() => memoryStatus('memory', 'info'), 60_000)
  memInterval.unref()

  const app = express()

  app.workersStarted = false
  app.workers = []
  app.runs = []
  app.jobReaper = null
  app.jobReaperRun = null

  app.locals = {
    connection,
    formatter,
    actorStorage,
    botDataStorage,
    keyStorage,
    objectStorage,
    remoteKeyStorage,
    client,
    distributor,
    signature,
    logger,
    authorizer,
    bots,
    activityHandler,
    origin,
    deliverer,
    indexFileName,
    profileFileName,
    stats,
    domainBlocker
  }

  app.disable('x-powered-by')

  if (trustProxy !== undefined) {
    app.set('trust proxy', trustProxy)
  }

  const rateLimitHandler = (req, res) => {
    res.status(429)
      .set('Content-Type', 'application/problem+json')
      .send({
        type: 'about:blank',
        status: 429,
        title: 'Too Many Requests',
        detail: 'You made too many requests.'
      })
  }

  app.use(rateLimit({
    identifier: 'steady-get',
    windowMs: 60 * 1000,
    limit: 2400,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: (req, res) => !['HEAD', 'GET'].includes(req.method),
    handler: rateLimitHandler,
    store: (redisClient)
      ? new RedisStore({
        prefix: `${origin}:steady-get:`,
        sendCommand: (...args) => redisClient.sendCommand(args)
      })
      : undefined
  }))

  app.use(rateLimit({
    identifier: 'burst-get',
    windowMs: 10 * 1000,
    limit: 1000,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: (req, res) => !['HEAD', 'GET'].includes(req.method),
    handler: rateLimitHandler,
    store: (redisClient)
      ? new RedisStore({
        prefix: `${origin}:burst-get:`,
        sendCommand: (...args) => redisClient.sendCommand(args)
      })
      : undefined
  }))

  app.use(rateLimit({
    identifier: 'post',
    windowMs: 60 * 1000,
    limit: 600,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: (req, res) => req.method !== 'POST',
    handler: rateLimitHandler,
    store: (redisClient)
      ? new RedisStore({
        prefix: `${origin}:post:`,
        sendCommand: (...args) => redisClient.sendCommand(args)
      })
      : undefined
  }))

  app.use(async (req, res, next) => {
    let id = req.get('x-request-id')
    if (!id || !id.match(UUID_REGEXP)) {
      id = randomUUID()
    }
    req.id = id
    res.set('X-Request-ID', id)
    next()
  })

  app.use(HTTPLogger({
    logger,
    level: logLevel,
    genReqId: (req) => req.id
  }))

  app.use(express.json({
    limit: '1mb',
    type: [
      'application/activity+json',
      'application/ld+json',
      'application/json'
    ],
    verify: (req, res, buf, encoding) => {
      req.rawBody = buf
    }
  }))
  app.use(express.urlencoded({ extended: true }))

  // These should not check HTTP Signature even if provided

  app.use('/', staticRouter)
  app.use('/', healthRouter)
  app.use('/', serverRouter)
  app.use('/', profileRouter)
  app.use('/', webfingerRouter)
  app.use('/', proxyRouter)
  app.use('/', nodeinfoRouter)
  app.use('/', robotsTxtRouter)
  app.use('/', faviconRouter)

  app.use('/', userRouter)
  app.use('/', collectionRouter)
  app.use('/', inboxRouter)
  app.use('/', objectRouter)
  app.use('/', sharedInboxRouter)

  app.use(async (req, res) => {
    if (req.accepts('json')) {
      const status = 404
      const title = http.STATUS_CODES[status] || 'Not Found'
      res.status(status)
      res.type('application/problem+json')
      res.json({
        type: 'about:blank',
        title,
        status,
        detail: 'Not found',
        instance: req.originalUrl
      })
    } else {
      res.status(404).send('Not found')
    }
  })

  app.use((err, req, res, next) => {
    const { logger } = req.app.locals
    if (err instanceof ActivityPubClientError) {
      logger.error({
        err,
        status: err.status,
        url: err.url,
        method: err.method
      }, 'ActivityPub client request failed')
      res.status(500).type('application/problem+json').json({
        type: 'about:blank',
        title: 'Internal Server Error',
        status: 500,
        detail: 'Internal Server Error'
      })
    } else {
      let status = 500
      if (err.status) {
        status = err.status
      }
      const title = (http.STATUS_CODES[status])
        ? http.STATUS_CODES[status]
        : 'Unknown Status'

      if (status >= 500 && status < 600) {
        logger.error(err)
      } else if (status >= 400 && status < 500) {
        logger.warn(err)
      } else {
        logger.debug(err)
      }
      const type = err.type || 'about:blank'
      const problemTitle = err.title || title
      const extra = Object.fromEntries(
        Object.entries(err).filter(
          ([k]) => !['status', 'type', 'title', 'detail', 'stack'].includes(k)
        )
      )
      res.status(status)
      res.type('application/problem+json')
      res.json({ type, title: problemTitle, status, detail: err.message, ...extra })
    }
  })

  app.onIdle = async () => {
    logger.debug('Awaiting components')
    await jobQueue.onIdle('intake')
    await jobQueue.onIdle('fanoutpublic')
    await jobQueue.onIdle('deliverpublic')
    await jobQueue.onIdle('delivery')
    await jobQueue.onIdle('fanout')
    await jobQueue.onIdle('delivery')
    await jobQueue.onIdle('distribution')
    logger.debug('Done awaiting components')
  }

  app.initializeNetwork = async function () {
    const bots = this.locals.bots
    for (const key in bots) {
      const bot = bots[key]
      await bot.initializeNetwork()
    }
  }

  app.startWorkers = async function () {
    if (!this.workersStarted) {
      this.workersStarted = true

      const workerTypes = [
        [deliveryWorkerCount, DeliveryWorker, { actorStorage, activityHandler, bots }],
        [distributionWorkerCount, DistributionWorker, { client }],
        [fanoutWorkerCount, FanoutWorker, { distributor }],
        [intakeWorkerCount, IntakeWorker, { deliverer, bots }],
        [fanoutPublicWorkerCount, FanoutPublicWorker, { deliverer, bots }],
        [deliverPublicWorkerCount, DeliverPublicWorker, { deliverer, bots }]
      ]

      for (const workerType of workerTypes) {
        const result = createWorkers(logger, workerType[0], workerType[1], jobQueue, logger, workerType[2])

        this.workers = this.workers.concat(result.workers)
        this.runs = this.runs.concat(result.runs)
      }

      this.jobReaper = new JobReaper(jobQueue, logger)
      this.jobReaperRun = this.jobReaper.run().catch((err) => {
        logger.error({ err }, 'unexpected error in job reaper')
      })

      memoryStatus('workers initialized')
    }
  }

  app.cleanup = async function () {
    logger.info('Closing app')
    for (const worker of this.workers) {
      worker.stop()
    }
    if (this.jobReaper) {
      this.jobReaper.stop()
    }
    jobQueue.abort()
    await Promise.allSettled(this.runs)
    if (this.jobReaperRun) {
      await this.jobReaperRun
    }
    if (redisClient) {
      logger.info('Closing Redis connection')
      await redisClient.disconnect()
    }
    logger.info('Closing database connection')
    await connection.close()
    clearInterval(memInterval)
    logger.info('Done')
  }

  memoryStatus('app initialized', 'info')

  return app
}
