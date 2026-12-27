#!/usr/bin/env node
/**
 * Seed the development admin account.
 * Reads ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD from backend/.env.
 * Creates the account only if it does not exist and never stores plaintext.
 */
import { env } from '../config/env.js'
import { connectDB, disconnectDB } from '../config/db.js'
import User from '../models/User.js'
import { ROLES } from '../utils/constants.js'

async function main() {
  if (!env.ADMIN_PASSWORD) {
    throw new Error('ADMIN_PASSWORD is required in the environment (see backend/.env.example)')
  }
  if (env.ADMIN_PASSWORD.length < 8) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters')
  }
  if (env.isProduction && env.ADMIN_PASSWORD === 'Admin@12345') {
    throw new Error('Change ADMIN_PASSWORD from the development default before production')
  }

  await connectDB()
  try {
    const email = env.ADMIN_EMAIL.toLowerCase().trim()
    const existing = await User.findOne({ email })
    if (existing) {
      if (existing.role !== ROLES.ADMIN) {
        throw new Error(`The email ${email} already belongs to a non-admin account`)
      }
      console.log(`[seedAdmin] Admin account already exists (${email}). Nothing changed.`)
      return
    }
    await User.create({
      name: env.ADMIN_NAME,
      email,
      password: env.ADMIN_PASSWORD, // hashed by the User pre-save hook (bcryptjs)
      role: ROLES.ADMIN,
      isActive: true,
    })
    console.log(`[seedAdmin] Admin account created (${email}). Password was hashed and is not logged.`)
  } finally {
    await disconnectDB()
  }
}

main().catch((error) => {
  console.error('[seedAdmin] failed:', error.message)
  process.exit(1)
})
