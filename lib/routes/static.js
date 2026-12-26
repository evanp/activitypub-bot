import { Router } from 'express'
import { fileURLToPath } from 'node:url'

const router = Router()

const COMPONENT_BUNDLE_FILENAME = fileURLToPath(import.meta.resolve('@socialwebfoundation/ap-components/dist/ap-components.min.js'))
const COMPONENT_STYLESHEET_FILENAME = fileURLToPath(import.meta.resolve('@socialwebfoundation/ap-components/themes/default.css'))

router.get('/js/ap-components.min.js', (req, res) => {
  res.sendFile(COMPONENT_BUNDLE_FILENAME, { maxAge: 0 })
})

router.get('/css/default.css', (req, res) => {
  res.sendFile(COMPONENT_STYLESHEET_FILENAME, { maxAge: 0 })
})

export default router
