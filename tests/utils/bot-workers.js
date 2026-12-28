import { DeliveryWorker } from '../../lib/worker/deliveryworker.js'
import { DistributionWorker } from '../../lib/worker/distributionworker.js'
import { FanoutWorker } from '../../lib/worker/fanoutworker.js'
import { FanoutPublicWorker } from '../../lib/worker/fanoutpublicworker.js'
import { DeliverPublicWorker } from '../../lib/worker/deliverpublicworker.js'

export function startBotWorkers (jobQueue, logger, { actorStorage, activityHandler, bots, client, distributor, deliverer }) {
  const workers = [
    new DeliveryWorker(jobQueue, logger, { actorStorage, activityHandler, bots }),
    new DistributionWorker(jobQueue, logger, { client }),
    new FanoutWorker(jobQueue, logger, { distributor }),
    new FanoutPublicWorker(jobQueue, logger, { deliverer, bots }),
    new DeliverPublicWorker(jobQueue, logger, { deliverer, bots })
  ]
  const runs = workers.map(worker => worker.run())

  return async () => {
    for (const worker of workers) {
      worker.stop()
    }
    jobQueue.abort()
    await Promise.allSettled(runs)
  }
}
