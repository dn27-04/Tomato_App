export function roleHome(role) {
  switch (role) {
    case 'customer':
      return '/customer'
    case 'restaurant':
      return '/restaurant'
    case 'rider':
      return '/rider'
    case 'admin':
      return '/admin'
    default:
      return '/'
  }
}

export const ROLE_LABELS = {
  customer: 'Customer',
  restaurant: 'Restaurant',
  rider: 'Rider',
  admin: 'Administrator',
}
