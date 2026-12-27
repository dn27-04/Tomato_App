import { z } from 'zod'
import { normalizeLocation } from '../utils/geo.js'
import { ORDER_STATUS, PAYMENT_STATUS, ROLES, OFFER_STATUS } from '../utils/constants.js'

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a 24 character ObjectId')
const email = z.string().trim().toLowerCase().email('Enter a valid email address').max(160)
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password is too long')
  .regex(/[A-Za-z]/, 'Password must include a letter')
  .regex(/\d/, 'Password must include a number')
const phone = z.string().trim().regex(/^[+\d][\d\s-]{6,18}$/, 'Enter a valid phone number').or(z.literal(''))
const location = z
  .object({
    lat: z.coerce.number().optional(),
    lng: z.coerce.number().optional(),
    latitude: z.coerce.number().optional(),
    longitude: z.coerce.number().optional(),
  })
  .refine((value) => Boolean(normalizeLocation(value)), { message: 'Provide valid latitude and longitude' })
  .transform((value) => normalizeLocation(value))

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name is too short').max(80),
  email,
  password,
  phone: phone.optional().default(''),
  role: z.enum([ROLES.CUSTOMER, ROLES.RESTAURANT, ROLES.RIDER], {
    errorMap: () => ({ message: 'Role must be customer, restaurant or rider' }),
  }),
  restaurantName: z.string().trim().max(100).optional(),
  restaurantAddress: z.string().trim().max(400).optional(),
  address: z.string().trim().max(400).optional(),
  cuisine: z.string().trim().max(60).optional(),
  location: location.optional(),
  capacity: z.coerce.number().int().min(1).max(20).optional(),
  vehicle: z.string().trim().max(40).optional(),
})

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required').max(128),
  role: z.enum(Object.values(ROLES)).optional(),
})

export const adminLoginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required').max(128),
})

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  phone: phone.optional(),
})

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: password,
})

const orderItemSchema = z
  .object({
    menuItemId: objectId.optional(),
    menu_item_id: objectId.optional(),
    id: objectId.optional(),
    quantity: z.coerce.number().int().min(1).max(50).default(1),
  })
  .transform((value) => ({
    menuItemId: value.menuItemId || value.menu_item_id || value.id,
    quantity: value.quantity,
  }))
  .refine((value) => Boolean(value.menuItemId), { message: 'menuItemId is required for every item' })

export const createOrderSchema = z
  .object({
    restaurantId: objectId.optional(),
    restaurant_id: objectId.optional(),
    items: z.array(orderItemSchema).min(1, 'Add at least one item').max(50),
    deliveryAddress: z.string().trim().min(5, 'Delivery address is too short').max(400).optional(),
    delivery_address: z.string().trim().min(5).max(400).optional(),
    deliveryLocation: location.optional(),
    delivery_location: location.optional(),
    paymentMethod: z.enum(['mock']).optional().default('mock'),
  })
  .transform((value) => ({
    restaurantId: value.restaurantId || value.restaurant_id,
    items: value.items,
    deliveryAddress: value.deliveryAddress || value.delivery_address,
    deliveryLocation: value.deliveryLocation || value.delivery_location,
  }))
  .refine((value) => Boolean(value.restaurantId), { message: 'restaurantId is required', path: ['restaurantId'] })
  .refine((value) => Boolean(value.deliveryAddress), { message: 'deliveryAddress is required', path: ['deliveryAddress'] })
  .refine((value) => Boolean(value.deliveryLocation), { message: 'deliveryLocation is required', path: ['deliveryLocation'] })

export const orderStatusSchema = z.object({
  status: z.enum(Object.values(ORDER_STATUS)),
  reason: z.string().trim().max(300).optional(),
})

export const cancelOrderSchema = z.object({
  reason: z.string().trim().max(300).optional(),
})

export const locationPingSchema = z
  .object({
    latitude: z.coerce.number().optional(),
    longitude: z.coerce.number().optional(),
    lat: z.coerce.number().optional(),
    lng: z.coerce.number().optional(),
    timestamp: z.union([z.string(), z.number()]).optional(),
  })
  .refine(
    (v) => Boolean(normalizeLocation({ lat: v.latitude ?? v.lat, lng: v.longitude ?? v.lng })),
    { message: 'latitude and longitude must be valid coordinates' },
  )
  .transform((v) => ({
    latitude: v.latitude ?? v.lat,
    longitude: v.longitude ?? v.lng,
    timestamp: v.timestamp,
  }))

export const availabilitySchema = z
  .object({
    availability: z.enum(['online', 'offline']),
    latitude: z.coerce.number().optional(),
    longitude: z.coerce.number().optional(),
    lat: z.coerce.number().optional(),
    lng: z.coerce.number().optional(),
  })
  .transform((v) => ({
    availability: v.availability,
    latitude: v.latitude ?? v.lat,
    longitude: v.longitude ?? v.lng,
  }))
  .refine((v) => v.availability !== 'online' || (v.latitude === undefined && v.longitude === undefined) || Boolean(normalizeLocation(v)), {
    message: 'Valid latitude and longitude are required',
  })

export const menuItemCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(400).optional().default(''),
  price: z.coerce.number().min(1).max(100000),
  category: z.string().trim().max(40).optional().default('Popular'),
  image: z.string().trim().url().max(500).or(z.literal('')).optional().default(''),
  isAvailable: z.boolean().optional().default(true),
})

export const menuItemUpdateSchema = menuItemCreateSchema.partial()

export const restaurantUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: phone.optional(),
  address: z.string().trim().min(5).max(400).optional(),
  location: location.optional(),
  cuisine: z.string().trim().max(60).optional(),
  image: z.string().trim().url().max(500).or(z.literal('')).optional(),
  deliveryFee: z.coerce.number().min(0).max(1000).optional(),
  prepTimeMinutes: z.coerce.number().int().min(1).max(180).optional(),
  isAvailable: z.boolean().optional(),
  rating: z.coerce.number().min(0).max(5).optional(),
})

export const webhookBodySchema = z.record(z.any())

export const mockCheckoutSchema = z.object({ orderId: objectId })

export const supportAskSchema = z.object({
  question: z.string().trim().min(2, 'Ask a question').max(1000),
  orderId: objectId.optional(),
})

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  status: z.enum(Object.values(ORDER_STATUS)).optional(),
  paymentStatus: z.enum(Object.values(PAYMENT_STATUS)).optional(),
  search: z.string().trim().max(100).optional(),
  sort: z.enum(['newest', 'oldest', 'total_desc', 'total_asc']).optional().default('newest'),
})

export const offerQuerySchema = z.object({
  includeExpired: z.enum(['true', 'false']).optional().default('false'),
})

export const customerListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  search: z.string().trim().max(100).optional(),
  active: z.enum(['true', 'false']).optional(),
})

export const adminToggleSchema = z.object({ isActive: z.boolean() })

export const restaurantAdminUpdateSchema = z.object({
  isAvailable: z.boolean().optional(),
  ownerActive: z.boolean().optional(),
})

export const riderAdminUpdateSchema = z
  .object({
    isActive: z.boolean().optional(),
    capacity: z.coerce.number().int().min(1).max(20).optional(),
    availability: z.enum(['online', 'offline']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'No fields to update' })

export const paymentListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  status: z.enum(['pending', 'paid', 'failed', 'refunded']).optional(),
  search: z.string().trim().max(100).optional(),
})

export const evalActorsSchema = z.object({
  riders: z.coerce.number().int().min(1).max(500).default(10),
  restaurants: z.coerce.number().int().min(1).max(50).default(2),
  customers: z.coerce.number().int().min(1).max(200).default(5),
  near: z
    .object({
      lat: z.coerce.number().min(-90).max(90),
      lng: z.coerce.number().min(-180).max(180),
    })
    .optional()
    .default({ lat: 9.9252, lng: 78.1198 }),
  rider_capacity: z.coerce.number().int().min(1).max(20).optional().default(2),
})

export const adminRetrySchema = z.object({ force: z.boolean().optional().default(false) })

export { objectId, OFFER_STATUS }
