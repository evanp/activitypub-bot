import assert from 'node:assert'

import { Worker } from './worker.js'

export class DeliverPublicWorker extends Worker {
  #deliverer
  #bots

  constructor (jobQueue, logger, options = {}) {
    super(jobQueue, logger, options)
    assert.ok(options.deliverer)
    assert.ok(options.bots)
    this.#deliverer = options.deliverer
    this.#bots = options.bots
  }

  async doJob (payload, attempts) {
    ;
  }
}
