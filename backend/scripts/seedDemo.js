#!/usr/bin/env node
/**
 * Development demo seeder: creates real MongoDB records for every dashboard.
 * Safe to run once; if the demo customer already exists it exits without changes.
 */
import mongoose from 'mongoose'
import { env } from '../config/env.js'
import { connectDB, disconnectDB } from '../config/db.js'
import { closeRedis } from '../config/redis.js'
import User from '../models/User.js'
import Restaurant from '../models/Restaurant.js'
import Rider from '../models/Rider.js'
import Order from '../models/Order.js'
import Payment from '../models/Payment.js'
import RiderOffer from '../models/RiderOffer.js'
import { ORDER_STATUS, PAYMENT_STATUS, OFFER_STATUS, ROLES } from '../utils/constants.js'
import { randomNearby, toGeoPoint } from '../utils/geo.js'
import { classifyDelays } from '../services/geminiService.js'

const CENTER = { lat: 9.9252, lng: 78.1198 }
const DAY = 24 * 60 * 60 * 1000
const MIN = 60 * 1000
const PASSWORD = { customer: 'Customer@12345', restaurant: 'Restaurant@12345', rider: 'Rider@12345' }

function mulberry32(seed) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rng = mulberry32(20261226)
const rand = (min, max) => min + rng() * (max - min)
const randInt = (min, max) => Math.floor(rand(min, max + 1))

function startOfDayIST(offsetDays = 0, now = new Date()) {
  const offset = 330 * MIN
  const shifted = new Date(now.getTime() + offset)
  const start = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - offset
  return new Date(start - offsetDays * DAY)
}

const MENUS = {
  tomato: [
    { name: 'Tomato Signature Burger', description: 'Double patty, cheddar, crisp lettuce and smoked tomato sauce.', price: 249, category: 'Burgers', image: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=800&q=80' },
    { name: 'Margherita Pizza', description: 'Wood-fired crust, San Marzano tomatoes, fresh basil and mozzarella.', price: 329, category: 'Pizza', image: 'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=800&q=80' },
    { name: 'Peri Peri Fries', description: 'Golden fries tossed in a bright peri peri spice blend.', price: 129, category: 'Sides', image: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=800&q=80' },
    { name: 'Paneer Tikka Wrap', description: 'Charred paneer, mint chutney and crunchy onions in a warm wrap.', price: 219, category: 'Wraps', image: 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=800&q=80' },
    { name: 'Butter Chicken Rice Bowl', description: 'Creamy tomato butter chicken over jeera rice.', price: 299, category: 'Bowls', image: 'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=800&q=80' },
    { name: 'Cold Coffee', description: 'Slow-brewed coffee blended with milk and a touch of jaggery.', price: 99, category: 'Beverages', image: 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=800&q=80' },
  ],
  dosa: [
    { name: 'Masala Dosa', description: 'Crisp rice crepe with spiced potato filling and coconut chutney.', price: 149, category: 'Dosa', image: 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=800&q=80' },
    { name: 'Ghee Podi Dosa', description: 'Golden dosa dusted with gunpowder podi and nutty ghee.', price: 179, category: 'Dosa', image: 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=800&q=80' },
    { name: 'Idli Sambar', description: 'Steamed rice cakes with lentil sambar and two chutneys.', price: 99, category: 'Tiffin', image: 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=800&q=80' },
    { name: 'Medu Vada', description: 'Crisp outside, fluffy inside, served with sambar.', price: 89, category: 'Tiffin', image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=800&q=80' },
    { name: 'Filter Coffee', description: 'Strong South Indian degree coffee with frothy milk.', price: 59, category: 'Beverages', image: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=800&q=80' },
  ],
  pizza: [
    { name: 'Margherita Pizza', description: 'Tomato, basil and fior di latte on a blistered crust.', price: 349, category: 'Pizza', image: 'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=800&q=80' },
    { name: 'Farmhouse Pizza', description: 'Capsicum, onion, sweet corn, mushroom and mozzarella.', price: 429, category: 'Pizza', image: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=800&q=80' },
    { name: 'Cheesy Garlic Bread', description: 'Toasted baguette with garlic butter, herbs and molten cheese.', price: 179, category: 'Sides', image: 'https://images.unsplash.com/photo-1573140247632-f8fd74997d5c?auto=format&fit=crop&w=800&q=80' },
    { name: 'Tiramisu', description: 'Coffee-soaked ladyfingers layered with mascarpone cream.', price: 219, category: 'Desserts', image: 'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?auto=format&fit=crop&w=800&q=80' },
  ],
  bowl: [
    { name: 'Teriyaki Chicken Bowl', description: 'Glazed chicken, edamame, pickled cucumber and sesame rice.', price: 319, category: 'Bowls', image: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80' },
    { name: 'Buddha Bowl', description: 'Quinoa, roasted pumpkin, chickpeas, avocado and tahini.', price: 289, category: 'Bowls', image: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=800&q=80' },
    { name: 'Miso Soup', description: 'Warm miso broth with tofu, wakame and spring onion.', price: 109, category: 'Soups', image: 'https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=800&q=80' },
    { name: 'Mango Sticky Rice', description: 'Sweet coconut rice with ripe alphonso mango.', price: 199, category: 'Desserts', image: 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=800&q=80' },
  ],
}

const RESTAURANT_CONFIGS = [
  { key: 'tomato', owner: 'restaurant@tomato.com', ownerName: 'Meera Nair', name: 'Tomato Kitchen Coimbatore', cuisine: 'Burgers · Pizza · Bowls', address: '18 Race Course Road, Coimbatore', image: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1200&q=80', rating: 4.8, ratingCount: 2480, deliveryFee: 29, prep: 18, offset: { lat: 0.004, lng: 0.003 } },
  { key: 'dosa', owner: 'dosa@tomato.com', ownerName: 'Suresh Iyer', name: 'Dosa Junction', cuisine: 'South Indian · Tiffin', address: '42 Gandhipuram 4th Street, Coimbatore', image: 'https://images.unsplash.com/photo-1630383249896-424e482df921?auto=format&fit=crop&w=1200&q=80', rating: 4.7, ratingCount: 1840, deliveryFee: 19, prep: 12, offset: { lat: -0.008, lng: 0.006 } },
  { key: 'pizza', owner: 'pizza@tomato.com', ownerName: 'Luca Fernandes', name: 'Pizza Vespa', cuisine: 'Italian · Pizza · Desserts', address: '7 RS Puram West Lane, Coimbatore', image: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1200&q=80', rating: 4.6, ratingCount: 1320, deliveryFee: 39, prep: 20, offset: { lat: 0.010, lng: -0.007 } },
  { key: 'bowl', owner: 'bowl@tomato.com', ownerName: 'Ananya Rao', name: 'Bowl & Beyond', cuisine: 'Healthy · Asian · Bowls', address: '3 Peelamedu Avinashi Road, Coimbatore', image: 'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?auto=format&fit=crop&w=1200&q=80', rating: 4.5, ratingCount: 860, deliveryFee: 25, prep: 15, offset: { lat: -0.014, lng: -0.009 } },
]

const STREETS = [
  '12 Lake View Road, Coimbatore',
  '5th Cross, Saibaba Colony, Coimbatore',
  '88 Bharathiar Road, Ganapathy, Coimbatore',
  '23 Trichy Road, Sungam, Coimbatore',
  '41 DB Road, RS Puram, Coimbatore',
  '9 LIC Colony, Peelamedu, Coimbatore',
  '16 Thadagam Road, Velandipalayam, Coimbatore',
  '2 Anna Nagar, Civil Aerodrome Post, Coimbatore',
]

const RIDER_NAMES = ['Karthik Raja', 'Vignesh Kumar', 'Praveen S', 'Mohan Raj', 'Arun Prakash', 'Sathish M']
const CUSTOMER_NAMES = ['Aarav Sharma', 'Priya Balaji', 'Rohan Mehta', 'Meera Krishnan', 'Kabir Ali']

function iso(date) {
  return new Date(date)
}
function addMin(date, minutes) {
  return new Date(new Date(date).getTime() + minutes * MIN)
}

function buildItems(restaurant) {
  const chosen = [...restaurant.menu].sort(() => rng() - 0.5).slice(0, randInt(1, 3))
  return chosen.map((item) => ({
    menuItemId: item._id,
    name: item.name,
    price: item.price,
    quantity: randInt(1, 2),
    image: item.image || '',
  }))
}

function priceItems(items, deliveryFee) {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0)
  const tax = Math.round(subtotal * env.DEFAULT_TAX_RATE * 100) / 100
  const total = Math.round((subtotal + deliveryFee + tax) * 100) / 100
  return { subtotal, tax, total }
}

function buildOrder({ restaurant, customer, rider, createdAt, status, idx, late = false, cancelled = false, paymentDelay = 0, prepDelay = 0, assignmentDelay = 0, deliveryRide = null }) {
  const items = buildItems(restaurant)
  const { subtotal, tax, total } = priceItems(items, restaurant.deliveryFee)
  const createdAtDate = new Date(createdAt)
  // Cancelled history orders stop after ACCEPTED; they never reach pickup or delivery.
  const workflow = cancelled ? ORDER_STATUS.ACCEPTED : status
  const acceptedAt = workflow === ORDER_STATUS.PLACED ? null : addMin(createdAtDate, 2 + paymentDelay)
  const readyAt = [ORDER_STATUS.ACCEPTED, ORDER_STATUS.PLACED].includes(workflow) ? null : addMin(acceptedAt, restaurant.prepTimeMinutes + 6 + prepDelay)
  const assignedAt = [ORDER_STATUS.ACCEPTED, ORDER_STATUS.PLACED, ORDER_STATUS.CANCELLED].includes(workflow) ? null : addMin(readyAt, 1.5 + assignmentDelay)
  const pickedUpAt = [ORDER_STATUS.DELIVERED, ORDER_STATUS.PICKED_UP].includes(workflow) ? addMin(assignedAt, 3) : null
  const deliveredAt = workflow === ORDER_STATUS.DELIVERED ? addMin(pickedUpAt, deliveryRide ?? randInt(12, 24)) : null
  const estimatedDeliveryTime = addMin(createdAtDate, 38)

  const paymentStatus = workflow === ORDER_STATUS.PLACED
    ? PAYMENT_STATUS.PENDING
    : cancelled
      ? PAYMENT_STATUS.REFUNDED
      : PAYMENT_STATUS.PAID
  const finalStatus = cancelled ? ORDER_STATUS.CANCELLED : status
  const cancelledAt = cancelled ? addMin(acceptedAt, randInt(2, 8)) : null

  const timeline = [{ status: ORDER_STATUS.PLACED, at: createdAtDate, byRole: 'customer', note: 'Order placed.' }]
  if (acceptedAt) timeline.push({ status: ORDER_STATUS.ACCEPTED, at: acceptedAt, byRole: 'system', note: 'Payment confirmed by signed provider webhook. Order accepted.' })
  if (readyAt) timeline.push({ status: ORDER_STATUS.READY, at: readyAt, byRole: 'restaurant', note: 'Order marked READY for pickup.' })
  if (assignedAt) timeline.push({ status: 'RIDER_ASSIGNED', at: assignedAt, byRole: 'rider', note: 'Rider accepted the dispatch offer.' })
  if (pickedUpAt) timeline.push({ status: ORDER_STATUS.PICKED_UP, at: pickedUpAt, byRole: 'rider', note: 'Rider picked up the order.' })
  if (deliveredAt) timeline.push({ status: ORDER_STATUS.DELIVERED, at: deliveredAt, byRole: 'rider', note: 'Order delivered to the customer.' })
  if (cancelledAt) timeline.push({ status: ORDER_STATUS.CANCELLED, at: cancelledAt, byRole: 'customer', note: 'Customer cancelled before preparation was completed.' })

  const deliveryLoc = randomNearby(CENTER, 2.4)
  const dispatched = Boolean(rider && assignedAt)
  const order = {
    _id: new mongoose.Types.ObjectId(),
    customerId: customer._id,
    restaurantId: restaurant._id,
    riderId: dispatched ? rider._id : null,
    items,
    subtotal,
    deliveryFee: restaurant.deliveryFee,
    tax,
    total,
    currency: 'INR',
    status: finalStatus,
    paymentStatus,
    paymentMethod: 'mock',
    deliveryAddress: STREETS[idx % STREETS.length],
    deliveryLocation: toGeoPoint(deliveryLoc),
    estimatedDeliveryTime,
    idempotencyKey: `seed-order-${idx}`,
    dispatchStatus: dispatched ? 'assigned' : finalStatus === ORDER_STATUS.READY ? 'waiting' : 'idle',
    dispatchAttempts: assignmentDelay > 0 ? 2 : 0,
    acceptedAt,
    readyAt,
    assignedAt,
    pickedUpAt,
    deliveredAt,
    cancelledAt,
    cancellationReason: cancelled ? 'Customer changed their mind' : '',
    cancelledByRole: cancelled ? 'customer' : '',
    timeline,
    createdAt: createdAtDate,
    updatedAt: deliveredAt || cancelledAt || pickedUpAt || readyAt || acceptedAt || createdAtDate,
  }
  const payment = {
    _id: new mongoose.Types.ObjectId(),
    orderId: order._id,
    amount: total,
    currency: 'INR',
    paymentStatus,
    provider: 'mock',
    webhookEventId: workflow === ORDER_STATUS.PLACED ? undefined : `evt_seed_${idx}`,
    paidAt: paymentStatus === PAYMENT_STATUS.PENDING ? null : acceptedAt,
    refundedAt: cancelled ? cancelledAt : null,
    createdAt: createdAtDate,
    updatedAt: cancelledAt || acceptedAt || createdAtDate,
  }
  const offers = []
  if (dispatched) {
    if (assignmentDelay > 1) {
      const otherRider = demoRiders[(demoRiders.indexOf(rider) + 1) % demoRiders.length]
      offers.push({
        _id: new mongoose.Types.ObjectId(),
        riderId: otherRider._id,
        orderId: order._id,
        status: OFFER_STATUS.EXPIRED,
        expiresAt: addMin(readyAt, 0.5),
        respondedAt: addMin(readyAt, 0.5),
        acceptedAt: null,
        expiryReason: 'timeout',
        distanceKm: 1.2,
        etaMinutes: 18,
        attempt: 0,
        createdAt: readyAt,
        updatedAt: addMin(readyAt, 0.5),
      })
    }
    offers.push({
      _id: new mongoose.Types.ObjectId(),
      riderId: rider._id,
      orderId: order._id,
      status: OFFER_STATUS.ACCEPTED,
      expiresAt: addMin(assignedAt, 0.4),
      acceptedAt: assignedAt,
      respondedAt: assignedAt,
      distanceKm: 0.8,
      etaMinutes: 16,
      attempt: assignmentDelay > 1 ? 1 : 0,
      createdAt: readyAt,
      updatedAt: assignedAt,
    })
  }
  return { order, payment, offers }
}

let demoRiders = []

async function main() {
  if (env.isProduction) throw new Error('seedDemo is for development and demo environments only')
  await connectDB()
  try {
    const existing = await User.findOne({ email: 'customer@tomato.com' })
    if (existing) {
      console.log('[seedDemo] Demo data already exists. Nothing changed.')
      return
    }

    // Admin account (same rules as seedAdmin).
    if (!(await User.findOne({ email: env.ADMIN_EMAIL.toLowerCase() }))) {
      await User.create({
        name: env.ADMIN_NAME,
        email: env.ADMIN_EMAIL.toLowerCase(),
        password: env.ADMIN_PASSWORD || 'Admin@12345',
        role: ROLES.ADMIN,
        isActive: true,
      })
    }

    const now = new Date()
    const customers = []
    for (let i = 0; i < CUSTOMER_NAMES.length; i += 1) {
      customers.push(
        await User.create({
          name: CUSTOMER_NAMES[i],
          email: i === 0 ? 'customer@tomato.com' : `customer${i + 1}@tomato.com`,
          password: PASSWORD.customer,
          phone: `98765${String(43210 + i)}`,
          role: ROLES.CUSTOMER,
        }),
      )
    }

    const restaurantOwners = []
    for (const config of RESTAURANT_CONFIGS) {
      restaurantOwners.push(
        await User.create({
          name: config.ownerName,
          email: config.owner,
          password: PASSWORD.restaurant,
          phone: `90031${String(Math.floor(10000 + rng() * 89999))}`,
          role: ROLES.RESTAURANT,
        }),
      )
    }

    const restaurants = []
    for (let i = 0; i < RESTAURANT_CONFIGS.length; i += 1) {
      const config = RESTAURANT_CONFIGS[i]
      restaurants.push(
        await Restaurant.create({
          ownerId: restaurantOwners[i]._id,
          name: config.name,
          email: config.owner,
          phone: restaurantOwners[i].phone,
          address: config.address,
          location: { type: 'Point', coordinates: [CENTER.lng + config.offset.lng, CENTER.lat + config.offset.lat] },
          cuisine: config.cuisine,
          image: config.image,
          rating: config.rating,
          ratingCount: config.ratingCount,
          deliveryFee: config.deliveryFee,
          prepTimeMinutes: config.prep,
          isAvailable: true,
          menu: MENUS[config.key],
        }),
      )
    }

    const riders = []
    for (let i = 0; i < RIDER_NAMES.length; i += 1) {
      const user = await User.create({
        name: RIDER_NAMES[i],
        email: i === 0 ? 'rider@tomato.com' : `rider${i + 1}@tomato.com`,
        password: PASSWORD.rider,
        phone: `90042${String(Math.floor(10000 + rng() * 89999))}`,
        role: ROLES.RIDER,
      })
      const loc = randomNearby(CENTER, 1.1)
      riders.push(
        await Rider.create({
          userId: user._id,
          currentLocation: toGeoPoint(loc),
          capacity: i === 0 ? 3 : 2,
          activeOrders: 0,
          availability: 'online',
          lastLocationUpdate: now,
          totalDeliveries: 0,
          vehicle: i % 2 ? 'Scooter' : 'Bike',
        }),
      )
    }
    demoRiders = riders

    const orders = []
    const payments = []
    const offers = []
    let idx = 1

    // Delivered and cancelled history across the last 14 days.
    for (let dayOffset = 13; dayOffset >= 1; dayOffset -= 1) {
      const dayStart = startOfDayIST(dayOffset, now)
      const count = randInt(7, 10)
      for (let j = 0; j < count; j += 1) {
        const restaurant = restaurants[randInt(0, restaurants.length - 1)]
        const customer = customers[randInt(0, customers.length - 1)]
        const rider = riders[randInt(0, riders.length - 1)]
        const createdAt = addMin(dayStart, randInt(10 * 60, 22 * 60) + randInt(0, 59))
        const cancelled = rng() < 0.09
        const late = !cancelled && rng() < 0.24
        const built = buildOrder({
          restaurant,
          customer,
          rider: cancelled ? null : rider,
          createdAt,
          status: ORDER_STATUS.DELIVERED,
          idx,
          cancelled,
          paymentDelay: late && rng() < 0.2 ? 14 : 0,
          prepDelay: late ? randInt(16, 28) : 0,
          assignmentDelay: late && rng() < 0.5 ? randInt(5, 9) : 0,
          deliveryRide: late && rng() < 0.45 ? randInt(32, 42) : null,
        })
        orders.push(built.order)
        payments.push(built.payment)
        offers.push(...built.offers)
        idx += 1
      }
    }

    // Today's delivered orders.
    for (let j = 0; j < 4; j += 1) {
      const restaurant = restaurants[j % restaurants.length]
      const customer = customers[j % customers.length]
      const rider = riders[(j + 2) % riders.length]
      const createdAt = new Date(now.getTime() - (190 + randInt(0, 70)) * MIN - j * 7 * MIN)
      const late = j === 0
      const built = buildOrder({
        restaurant,
        customer,
        rider,
        createdAt,
        status: ORDER_STATUS.DELIVERED,
        idx,
        prepDelay: late ? 20 : 0,
        assignmentDelay: late ? 6 : 0,
        deliveryRide: late ? 34 : null,
      })
      orders.push(built.order)
      payments.push(built.payment)
      offers.push(...built.offers)
      idx += 1
    }

    // Active orders for today's dashboards.
    const activeSpecs = [
      { restaurant: restaurants[0], customer: customers[0], status: ORDER_STATUS.PLACED, createdAt: new Date(now.getTime() - 8 * MIN) },
      { restaurant: restaurants[1], customer: customers[4], status: ORDER_STATUS.ACCEPTED, createdAt: new Date(now.getTime() - 12 * MIN) },
      { restaurant: restaurants[1], customer: customers[1], status: ORDER_STATUS.ACCEPTED, createdAt: new Date(now.getTime() - 22 * MIN) },
      { restaurant: restaurants[2], customer: customers[2], status: ORDER_STATUS.PICKED_UP, createdAt: new Date(now.getTime() - 46 * MIN), rider: riders[1], pickedUpOffset: 8, estOffset: 9 },
      { restaurant: restaurants[0], customer: customers[0], status: ORDER_STATUS.READY, createdAt: new Date(now.getTime() - 37 * MIN), rider: riders[0], readyOffset: 5, assignedOffset: 4, estOffset: -3 },
      { restaurant: restaurants[3], customer: customers[3], status: ORDER_STATUS.READY, createdAt: new Date(now.getTime() - 27 * MIN), rider: null, readyOffset: 2, estOffset: 12 },
    ]

    for (const spec of activeSpecs) {
      const items = buildItems(spec.restaurant)
      const { subtotal, tax, total } = priceItems(items, spec.restaurant.deliveryFee)
      const createdAt = spec.createdAt
      const acceptedAt = spec.status === ORDER_STATUS.PLACED ? null : addMin(createdAt, 2)
      const readyAt = [ORDER_STATUS.READY, ORDER_STATUS.PICKED_UP].includes(spec.status)
        ? new Date(now.getTime() - (spec.readyOffset ?? 2) * MIN)
        : null
      const assignedAt = spec.rider && readyAt ? new Date(now.getTime() - (spec.assignedOffset ?? 1) * MIN) : null
      const pickedUpAt = spec.status === ORDER_STATUS.PICKED_UP ? new Date(now.getTime() - (spec.pickedUpOffset ?? 4) * MIN) : null
      const estimatedDeliveryTime = new Date(now.getTime() + (spec.estOffset ?? 20) * MIN)
      const orderId = new mongoose.Types.ObjectId()
      const timeline = [{ status: ORDER_STATUS.PLACED, at: createdAt, byRole: 'customer', note: 'Order placed.' }]
      if (acceptedAt) timeline.push({ status: ORDER_STATUS.ACCEPTED, at: acceptedAt, byRole: 'system', note: 'Payment confirmed by signed provider webhook. Order accepted.' })
      if (readyAt) timeline.push({ status: ORDER_STATUS.READY, at: readyAt, byRole: 'restaurant', note: 'Order marked READY for pickup.' })
      if (assignedAt) timeline.push({ status: 'RIDER_ASSIGNED', at: assignedAt, byRole: 'rider', note: 'Rider accepted the dispatch offer.' })
      if (pickedUpAt) timeline.push({ status: ORDER_STATUS.PICKED_UP, at: pickedUpAt, byRole: 'rider', note: 'Rider picked up the order.' })
      const deliveryLoc = randomNearby(CENTER, 2.2)
      orders.push({
        _id: orderId,
        customerId: spec.customer._id,
        restaurantId: spec.restaurant._id,
        riderId: spec.rider ? spec.rider._id : null,
        items,
        subtotal,
        deliveryFee: spec.restaurant.deliveryFee,
        tax,
        total,
        currency: 'INR',
        status: spec.status,
        paymentStatus: spec.status === ORDER_STATUS.PLACED ? PAYMENT_STATUS.PENDING : PAYMENT_STATUS.PAID,
        paymentMethod: 'mock',
        deliveryAddress: STREETS[idx % STREETS.length],
        deliveryLocation: toGeoPoint(deliveryLoc),
        estimatedDeliveryTime,
        idempotencyKey: `seed-order-${idx}`,
        dispatchStatus: spec.rider ? 'assigned' : spec.status === ORDER_STATUS.READY ? 'waiting' : 'idle',
        dispatchAttempts: 0,
        acceptedAt,
        readyAt,
        assignedAt,
        pickedUpAt,
        deliveredAt: null,
        timeline,
        createdAt,
        updatedAt: pickedUpAt || assignedAt || readyAt || acceptedAt || createdAt,
      })
      payments.push({
        _id: new mongoose.Types.ObjectId(),
        orderId,
        amount: total,
        currency: 'INR',
        paymentStatus: spec.status === ORDER_STATUS.PLACED ? PAYMENT_STATUS.PENDING : PAYMENT_STATUS.PAID,
        provider: 'mock',
        webhookEventId: spec.status === ORDER_STATUS.PLACED ? undefined : `evt_seed_${idx}`,
        paidAt: acceptedAt,
        createdAt,
        updatedAt: acceptedAt || createdAt,
      })
      if (spec.rider && readyAt && assignedAt) {
        offers.push({
          _id: new mongoose.Types.ObjectId(),
          riderId: spec.rider._id,
          orderId,
          status: OFFER_STATUS.ACCEPTED,
          expiresAt: addMin(assignedAt, 0.4),
          acceptedAt: assignedAt,
          respondedAt: assignedAt,
          distanceKm: 0.7,
          etaMinutes: 15,
          attempt: 0,
          createdAt: readyAt,
          updatedAt: assignedAt,
        })
      }
      idx += 1
    }

    await Order.insertMany(orders)
    await Payment.insertMany(payments)
    if (offers.length) await RiderOffer.insertMany(offers)

    // Recompute rider counters from the orders we actually inserted.
    for (const rider of riders) {
      const activeOrders = orders.filter(
        (o) => String(o.riderId) === String(rider._id) && [ORDER_STATUS.READY, ORDER_STATUS.PICKED_UP].includes(o.status),
      ).length
      const totalDeliveries = orders.filter(
        (o) => String(o.riderId) === String(rider._id) && o.status === ORDER_STATUS.DELIVERED,
      ).length
      await Rider.updateOne({ _id: rider._id }, { $set: { activeOrders, totalDeliveries } })
    }

    // Seed AI Operations using the same classification pipeline (fallback when no Gemini key).
    try {
      const classified = await classifyDelays({ limit: 30 })
      console.log(`[seedDemo] Delay classifications created: ${classified.processed} (source: ${classified.source})`)
    } catch (error) {
      console.warn('[seedDemo] Delay classification skipped:', error.message)
    }

    console.log('[seedDemo] Demo data inserted:', {
      customers: customers.length,
      restaurants: restaurants.length,
      riders: riders.length,
      orders: orders.length,
    })
    console.log('[seedDemo] Demo logins:')
    console.log('  Customer:   customer@tomato.com / Customer@12345')
    console.log('  Restaurant: restaurant@tomato.com / Restaurant@12345')
    console.log('  Rider:      rider@tomato.com / Rider@12345')
    console.log(`  Admin:      ${env.ADMIN_EMAIL} (password from ADMIN_PASSWORD, not printed)`)
  } finally {
    await closeRedis().catch(() => {})
    await disconnectDB()
  }
}

main().catch((error) => {
  console.error('[seedDemo] failed:', error)
  process.exit(1)
})
