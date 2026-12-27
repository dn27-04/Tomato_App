import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { env } from './env.js'

const here = path.dirname(fileURLToPath(import.meta.url))
let memoryServer = null
let connecting = null


export async function connectDB(uri = env.MONGO_URI) {
  if (mongoose.connection.readyState === 1) return mongoose.connection
  if (connecting) return connecting

  connecting = (async () => {
    let target = uri
    if (!target) {
      if (env.isProduction) throw new Error('MONGO_URI is required in production')
      const dbPath = path.resolve(here, '../../.data/mongo')
      fs.mkdirSync(dbPath, { recursive: true })
      memoryServer = await MongoMemoryServer.create({
        instance: { dbPath, storageEngine: 'wiredTiger' },
      })
      target = memoryServer.getUri('tomato')
    }
    await mongoose.connect(target, {
      serverSelectionTimeoutMS: 20000,
      maxPoolSize: 50,
      autoIndex: env.NODE_ENV !== 'production',
    })
    if (env.NODE_ENV !== 'test') {
      console.log(`[db] MongoDB connected (${memoryServer ? 'local persistent' : 'external'})`)
    }
    return mongoose.connection
  })()

  try {
    return await connecting
  } catch (error) {
    connecting = null
    throw error
  }
}

export async function disconnectDB() {
  connecting = null
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect()
  }
  if (memoryServer) {
    const server = memoryServer
    memoryServer = null
    await server.stop()
  }
}

export function getMemoryServer() {
  return memoryServer
}

export function transactionsSupported() {
  const topology = mongoose.connection?.client?.topology
  const description = topology?.description
  return Boolean(description?.hasKnownServers && /ReplicaSet|Sharded|LoadBalanced/.test(description?.type || ''))
}
