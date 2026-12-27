import crypto from 'node:crypto'
import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import User from '../models/User.js'
import Rider from '../models/Rider.js'
import Restaurant, { DEFAULT_MENU } from '../models/Restaurant.js'
import { env } from '../config/env.js'
import { ApiError, asyncHandler } from '../utils/ApiError.js'
import { randomNearby, toGeoPoint } from '../utils/geo.js'
import { generateToken } from '../utils/generateToken.js'
import { ROLES } from '../utils/constants.js'

/**
 * POST /api/eval/actors
 * Creates isolated actors for evaluation / load tests. Enabled only when
 * ENABLE_EVAL_ACTORS=true. Never expose this in production.
 */
export const createEvalActors = asyncHandler(async (req, res) => {
  if (!env.ENABLE_EVAL_ACTORS) {
    throw ApiError.notFound('Evaluation endpoints are disabled', 'EVAL_DISABLED')
  }
  const { riders: riderCount, restaurants: restaurantCount, customers: customerCount, near, rider_capacity: capacity } = req.body
  const suffix = `${Date.now().toString(36)}${crypto.randomBytes(4).toString('hex')}`
  const now = new Date()
  // Cost 4 keeps bulk actor creation fast. These are throwaway eval accounts only.
  const passwordHash = await bcrypt.hash(`Eval@${suffix}`, 4)

  const makeUsers = (count, role, label) =>
    Array.from({ length: count }, (_, i) => ({
      _id: new mongoose.Types.ObjectId(),
      name: `Eval ${label} ${i + 1}`,
      email: `eval+${suffix}-${role}-${i + 1}@eval.tomato.local`,
      password: passwordHash,
      phone: `9${String(Math.floor(100000000 + Math.random() * 899999999))}`,
      role,
      isActive: true,
    }))

  const riderUsers = makeUsers(riderCount, ROLES.RIDER, 'Rider')
  const restaurantUsers = makeUsers(restaurantCount, ROLES.RESTAURANT, 'Restaurant')
  const customerUsers = makeUsers(customerCount, ROLES.CUSTOMER, 'Customer')

  await User.insertMany([...riderUsers, ...restaurantUsers, ...customerUsers], { ordered: true })

  const riderDocs = await Rider.insertMany(
    riderUsers.map((user) => ({
      userId: user._id,
      currentLocation: toGeoPoint(randomNearby(near, 0.9)),
      capacity,
      activeOrders: 0,
      availability: 'online',
      lastLocationUpdate: now,
      totalDeliveries: 0,
      vehicle: 'Bike',
    })),
  )

  const restaurantDocs = await Restaurant.insertMany(
    restaurantUsers.map((user, i) => {
      const loc = randomNearby(near, 1.4)
      return {
        ownerId: user._id,
        name: `Eval Kitchen ${suffix.slice(-4)}-${i + 1}`,
        email: user.email,
        phone: user.phone,
        address: `Eval Street ${i + 1}, Near ${near.lat.toFixed(3)}, ${near.lng.toFixed(3)}`,
        location: { type: 'Point', coordinates: [loc.lng, loc.lat] },
        cuisine: ['Burgers', 'Pizza', 'Indian', 'Chinese', 'Cafe'][i % 5],
        deliveryFee: 29,
        prepTimeMinutes: 15,
        rating: 4.5,
        isAvailable: true,
        menu: DEFAULT_MENU.map((item) => ({ ...item, _id: new mongoose.Types.ObjectId() })),
      }
    }),
  )

  res.status(201).json({
    riders: riderDocs.map((rider, i) => ({
      id: String(rider._id),
      token: generateToken(riderUsers[i]),
      capacity: rider.capacity,
    })),
    restaurants: restaurantDocs.map((restaurant, i) => ({
      id: String(restaurant._id),
      token: generateToken(restaurantUsers[i]),
    })),
    customers: customerUsers.map((customer) => ({
      id: String(customer._id),
      token: generateToken(customer),
    })),
  })
})
