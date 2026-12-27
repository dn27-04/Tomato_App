import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'

export function generateToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      role: user.role,
      email: user.email,
      name: user.name,
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN, issuer: 'tomato-api', audience: 'tomato-web' },
  )
}

export function verifyToken(token) {
  return jwt.verify(token, env.JWT_SECRET, { issuer: 'tomato-api', audience: 'tomato-web' })
}

export function cookieOptions() {
  return {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: env.isProduction ? 'none' : 'lax',
    maxAge: 24 * 60 * 60 * 1000,
    path: '/',
  }
}
