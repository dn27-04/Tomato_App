import { env } from './env.js'

export const geminiConfig = {
  apiKey: env.GEMINI_API_KEY,
  model: env.GEMINI_MODEL,
  endpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
}

export function isGeminiConfigured() {
  return Boolean(geminiConfig.apiKey)
}

/**
 * Low-level generateContent call.
 * @param {{ system: string, user: string, responseMimeType?: string, temperature?: number }} params
 */
export async function generateGeminiContent({
  system,
  user,
  responseMimeType,
  temperature = 0.2,
  model = geminiConfig.model,
}) {
  if (!geminiConfig.apiKey) throw new Error('GEMINI_API_KEY is not configured')
  const url = `${geminiConfig.endpoint}/${encodeURIComponent(model)}:generateContent`
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: {
      temperature,
      maxOutputTokens: 700,
      ...(responseMimeType ? { responseMimeType } : {}),
    },
  }
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20000)
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': geminiConfig.apiKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) {
      const message = payload?.error?.message || `Gemini API returned ${response.status}`
      const error = new Error(message)
      error.status = response.status
      throw error
    }
    const text = payload?.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('').trim()
    if (!text) throw new Error('Gemini API returned an empty response')
    return text
  } finally {
    clearTimeout(timeout)
  }
}
