import User from '../models/User.js'
import Restaurant from '../models/Restaurant.js'
import Rider from '../models/Rider.js'
import { env } from '../config/env.js'
import { ApiError, asyncHandler } from '../utils/ApiError.js'
import { cookieOptions, generateToken } from '../utils/generateToken.js'
import { ROLES } from '../utils/constants.js'

const DEFAULT_CENTER = { lat: 9.9252, lng: 78.1198 } // Coimbatore, Tamil Nadu

async function loadProfile(user) {
  if (user.role === ROLES.RESTAURANT) {
    return Restaurant.findOne({ ownerId: user._id }).then((doc) => (doc ? doc.toJSON() : null))
  }
  if (user.role === ROLES.RIDER) {
    return Rider.findOne({ userId: user._id }).then((doc) => (doc ? doc.toJSON() : null))
  }
  return null
}

function startSession(res, user) {
  const token = generateToken(user)
  res.cookie(env.COOKIE_NAME, token, cookieOptions())
  return token
}

function publicUser(user) {
  return user.toJSON()
}

export const register = asyncHandler(async (req, res) => {
  const { name, email, password, phone, role, restaurantName, restaurantAddress, address, cuisine, location, capacity, vehicle } = req.body

  const existing = await User.findOne({ email })
  if (existing) throw ApiError.conflict('An account with this email already exists', 'EMAIL_EXISTS')

  const user = await User.create({ name, email, password, phone, role })

  let profile = null
  try {
    if (role === ROLES.RIDER) {
      profile = await Rider.create({
        userId: user._id,
        capacity: capacity || env.RIDER_CAPACITY_DEFAULT,
        vehicle: vehicle || 'Bike',
        availability: 'offline',
      })
    } else if (role === ROLES.RESTAURANT) {
      const center = location || DEFAULT_CENTER
      profile = await Restaurant.create({
        ownerId: user._id,
        name: restaurantName || `${name}'s Kitchen`,
        email: user.email,
        phone: user.phone,
        address: restaurantAddress || address || 'Address not provided yet',
        location: { type: 'Point', coordinates: [center.lng, center.lat] },
        cuisine: cuisine || 'Multi-cuisine',
        menu: [],
      })
    }
  } catch (error) {
    await User.deleteOne({ _id: user._id })
    throw error
  }

  const token = startSession(res, user)
  res.status(201).json({
    success: true,
    message: 'Account created successfully',
    token,
    user: publicUser(user),
    profile: profile ? profile.toJSON() : null,
  })
})

export const login = asyncHandler(async (req, res) => {
  const { email, password, role } = req.body
  const user = await User.findOne({ email }).select('+password')
  if (!user || !(await user.comparePassword(password))) {
    throw ApiError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS')
  }
  if (!user.isActive) throw ApiError.forbidden('Your account has been deactivated', 'ACCOUNT_DISABLED')
  if (user.role === ROLES.ADMIN) {
    throw ApiError.forbidden('Admin accounts must use the admin login', 'ADMIN_USE_ADMIN_LOGIN')
  }
  if (role && role !== user.role) {
    throw ApiError.forbidden(`This account is registered as ${user.role}`, 'ROLE_MISMATCH')
  }
  user.lastLoginAt = new Date()
  await user.save({ validateBeforeSave: false })
  const token = startSession(res, user)
  res.json({
    success: true,
    message: 'Logged in successfully',
    token,
    user: publicUser(user),
    profile: await loadProfile(user),
  })
})

export const adminLogin = asyncHandler(async (req, res) => {
  const { email, password } = req.body
  const user = await User.findOne({ email }).select('+password')
  if (!user || !(await user.comparePassword(password))) {
    throw ApiError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS')
  }
  if (!user.isActive) throw ApiError.forbidden('Your account has been deactivated', 'ACCOUNT_DISABLED')
  if (user.role !== ROLES.ADMIN) {
    throw ApiError.forbidden('This login is only for administrators', 'ADMIN_ONLY')
  }
  user.lastLoginAt = new Date()
  await user.save({ validateBeforeSave: false })
  const token = startSession(res, user)
  res.json({
    success: true,
    message: 'Admin login successful',
    token,
    user: publicUser(user),
    profile: null,
  })
})

export const getMe = asyncHandler(async (req, res) => {
  res.json({ success: true, user: publicUser(req.user), profile: await loadProfile(req.user) })
})

export const logout = asyncHandler(async (_req, res) => {
  const options = cookieOptions()
  delete options.maxAge
  res.clearCookie(env.COOKIE_NAME, options)
  res.json({ success: true, message: 'Logged out successfully' })
})

export const updateMe = asyncHandler(async (req, res) => {
  if (req.body.name !== undefined) req.user.name = req.body.name
  if (req.body.phone !== undefined) req.user.phone = req.body.phone
  await req.user.save()
  res.json({ success: true, message: 'Profile updated', user: publicUser(req.user), profile: await loadProfile(req.user) })
})

export const changePassword = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('+password')
  if (!(await user.comparePassword(req.body.currentPassword))) {
    throw ApiError.badRequest('Current password is incorrect', 'INVALID_CURRENT_PASSWORD')
  }
  user.password = req.body.newPassword
  await user.save()
  res.json({ success: true, message: 'Password changed successfully' })
})
