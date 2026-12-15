import as2 from 'activitystrea.ms'
import contexts from './contexts/index.js'

for (const { urls, document } of contexts) {
  for (const url of urls) {
    as2.registerContext(url, document)
  }
}

export default as2
