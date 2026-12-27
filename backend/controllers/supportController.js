import { asyncHandler } from '../utils/ApiError.js'
import { answerSupportQuestion } from '../services/geminiService.js'

/** POST /api/support/ask — Gemini answers only from verified order tool data. */
export const askSupport = asyncHandler(async (req, res) => {
  const result = await answerSupportQuestion({
    customerId: req.user._id,
    question: req.body.question,
    orderId: req.body.orderId,
  })
  res.json({
    success: true,
    ...result,
  })
})
