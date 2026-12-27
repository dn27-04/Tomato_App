import mongoose from 'mongoose'
import { cleanJsonTransform, cleanSubdocumentTransform } from '../utils/jsonTransform.js'

export const DEFAULT_MENU = [
  {
    name: 'Tomato Signature Burger',
    description: 'Double patty, cheddar, crisp lettuce and our smoked tomato sauce.',
    price: 249,
    category: 'Burgers',
    image: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=800&q=80',
    isAvailable: true,
  },
  {
    name: 'Margherita Pizza',
    description: 'Wood-fired crust, San Marzano tomatoes, fresh basil and mozzarella.',
    price: 329,
    category: 'Pizza',
    image: 'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=800&q=80',
    isAvailable: true,
  },
  {
    name: 'Peri Peri Fries',
    description: 'Golden fries tossed in a bright peri peri spice blend.',
    price: 129,
    category: 'Sides',
    image: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=800&q=80',
    isAvailable: true,
  },
  {
    name: 'Cold Coffee',
    description: 'Slow-brewed coffee blended with milk and a touch of jaggery.',
    price: 99,
    category: 'Beverages',
    image: 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=800&q=80',
    isAvailable: true,
  },
]

const menuItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, default: '', maxlength: 400 },
    price: { type: Number, required: true, min: 1, max: 100000 },
    category: { type: String, trim: true, default: 'Popular' },
    image: { type: String, default: '' },
    isAvailable: { type: Boolean, default: true },
  },
  { timestamps: true, toJSON: { transform: cleanSubdocumentTransform } },
)

const restaurantSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, lowercase: true, trim: true, default: '' },
    phone: { type: String, trim: true, default: '' },
    address: { type: String, required: true, trim: true },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: {
        type: [Number],
        required: true,
        validate: {
          validator: (v) => v.length === 2 && v[0] >= -180 && v[0] <= 180 && v[1] >= -90 && v[1] <= 90,
          message: 'Restaurant coordinates are invalid',
        },
      },
    },
    cuisine: { type: String, trim: true, default: 'Multi-cuisine' },
    image: {
      type: String,
      default: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1200&q=80',
    },
    rating: { type: Number, default: 4.5, min: 0, max: 5 },
    ratingCount: { type: Number, default: 0, min: 0 },
    deliveryFee: { type: Number, default: 29, min: 0 },
    prepTimeMinutes: { type: Number, default: 20, min: 1 },
    menu: { type: [menuItemSchema], default: [] },
    isAvailable: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    toJSON: { transform: cleanJsonTransform },
  },
)

restaurantSchema.index({ location: '2dsphere' })
restaurantSchema.index({ isAvailable: 1, rating: -1 })
restaurantSchema.index({ name: 'text', cuisine: 'text', 'menu.name': 'text', 'menu.category': 'text' })

const Restaurant = mongoose.model('Restaurant', restaurantSchema)
export default Restaurant
