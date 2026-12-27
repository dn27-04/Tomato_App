import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

export const CartContext = createContext(null)
const STORAGE_KEY = 'tomato-cart-v1'
const TAX_RATE = 0.05

function loadCart() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null')
    if (parsed && Array.isArray(parsed.items) && parsed.restaurant?.id) return parsed
  } catch {
    // ignore corrupted local storage
  }
  return { restaurant: null, items: [] }
}

export function CartProvider({ children }) {
  const [cart, setCart] = useState(loadCart)

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cart))
    } catch {
      // storage may be unavailable in private mode; the in-memory cart still works
    }
  }, [cart])

  const addItem = useCallback((restaurant, item, quantity = 1) => {
    let replaced = false
    setCart((current) => {
      const sameRestaurant = current.restaurant && String(current.restaurant.id) === String(restaurant.id)
      if (!sameRestaurant) replaced = Boolean(current.items.length)
      const base = sameRestaurant ? current.items : []
      const existing = base.find((entry) => String(entry.menuItemId) === String(item.id || item.menuItemId))
      const items = existing
        ? base.map((entry) =>
            String(entry.menuItemId) === String(item.id || item.menuItemId)
              ? { ...entry, quantity: Math.min(50, entry.quantity + quantity) }
              : entry,
          )
        : [
            ...base,
            {
              menuItemId: String(item.id || item.menuItemId),
              name: item.name,
              price: Number(item.price),
              image: item.image || '',
              quantity,
            },
          ]
      return {
        restaurant: {
          id: String(restaurant.id),
          name: restaurant.name,
          address: restaurant.address || '',
          image: restaurant.image || '',
          deliveryFee: Number(restaurant.deliveryFee || 0),
          prepTimeMinutes: Number(restaurant.prepTimeMinutes || 15),
        },
        items,
      }
    })
    return replaced
  }, [])

  const updateQuantity = useCallback((menuItemId, quantity) => {
    setCart((current) => {
      const items = current.items
        .map((entry) => (String(entry.menuItemId) === String(menuItemId) ? { ...entry, quantity } : entry))
        .filter((entry) => entry.quantity > 0)
      return items.length ? { ...current, items } : { restaurant: null, items: [] }
    })
  }, [])

  const removeItem = useCallback((menuItemId) => {
    setCart((current) => {
      const items = current.items.filter((entry) => String(entry.menuItemId) !== String(menuItemId))
      return items.length ? { ...current, items } : { restaurant: null, items: [] }
    })
  }, [])

  const clearCart = useCallback(() => setCart({ restaurant: null, items: [] }), [])

  const totals = useMemo(() => {
    const itemCount = cart.items.reduce((sum, item) => sum + item.quantity, 0)
    const subtotal = cart.items.reduce((sum, item) => sum + item.price * item.quantity, 0)
    const deliveryFee = cart.items.length ? Number(cart.restaurant?.deliveryFee || 0) : 0
    const tax = Math.round(subtotal * TAX_RATE * 100) / 100
    const total = Math.round((subtotal + deliveryFee + tax) * 100) / 100
    return { itemCount, subtotal, deliveryFee, tax, total }
  }, [cart])

  const quantityOf = useCallback(
    (menuItemId) => cart.items.find((entry) => String(entry.menuItemId) === String(menuItemId))?.quantity || 0,
    [cart.items],
  )

  const value = useMemo(
    () => ({
      restaurant: cart.restaurant,
      items: cart.items,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      quantityOf,
      ...totals,
    }),
    [cart, addItem, updateQuantity, removeItem, clearCart, quantityOf, totals],
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart() {
  const context = useContext(CartContext)
  if (!context) throw new Error('useCart must be used inside CartProvider')
  return context
}

export default CartProvider
