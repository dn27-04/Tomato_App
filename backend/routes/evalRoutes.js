import { Router } from 'express'
import { validate } from '../middleware/validationMiddleware.js'
import { evalActorsSchema } from '../middleware/schemas.js'
import { createEvalActors } from '../controllers/evalController.js'

const router = Router()

// POST /api/eval/actors — enabled only when ENABLE_EVAL_ACTORS=true
router.post('/actors', validate(evalActorsSchema), createEvalActors)

export default router
