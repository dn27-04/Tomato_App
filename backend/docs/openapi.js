const json = (schema) => ({ 'application/json': { schema } })
const ref = (name) => ({ $ref: `#/components/schemas/${name}` })
const pathParam = (name, description = '') => ({ name, in: 'path', required: true, schema: { type: 'string' }, description })
const queryParam = (name, description = '', schema = { type: 'string' }, required = false) => ({ name, in: 'query', required, schema, description })
const headerParam = (name, description, required = true, schema = { type: 'string' }) => ({ name, in: 'header', required, schema, description })
const errorResponse = (description) => ({ description, content: json(ref('Error')) })
const ok = (description, schema = ref('Success')) => ({ description, content: json(schema) })

const auth = [{ bearerAuth: [] }, { cookieAuth: [] }]
const adminAuth = [{ bearerAuth: [] }, { cookieAuth: [] }]

function op(tag, summary, options = {}) {
  const {
    description = '',
    security = 'user',
    body,
    params = [],
    query = [],
    headers = [],
    successStatus = '200',
    successDescription = 'Success',
    successSchema = ref('Success'),
    errors = [],
    rawBody = null,
  } = options
  const operation = {
    tags: [tag],
    summary,
    description,
    ...(security === 'public' ? { security: [] } : security === 'admin' ? { security: adminAuth } : security === 'user' ? { security: auth } : {}),
    ...(params.length || query.length || headers.length ? { parameters: [...params, ...query, ...headers] } : {}),
    responses: {
      [successStatus]: ok(successDescription, successSchema),
      ...Object.fromEntries(errors.map(([code, desc]) => [code, errorResponse(desc)])),
    },
  }
  if (rawBody) {
    operation.requestBody = {
      required: true,
      content: { 'application/json': { schema: rawBody.schema || ref('WebhookEvent') } },
    }
  } else if (body) {
    operation.requestBody = { required: true, content: json(body) }
  }
  return operation
}

const errorDefaults = [['400', 'Validation error'], ['401', 'Authentication required or token invalid'], ['500', 'Internal server error']]
const userErrors = [...errorDefaults, ['403', 'Forbidden for this role or resource']]
const adminErrors = [...userErrors]

export const openapiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Tomato API',
    version: '1.0.0',
    description: `Tomato is an AI-powered food delivery, intelligent rider dispatch and real-time tracking platform.

### Authentication
Call \`POST /api/auth/login\` (or \`/api/auth/admin/login\`). The JWT is returned as \`token\` and also set as an httpOnly cookie \`tomato_token\`. Send it as \`Authorization: Bearer <token>\` or rely on the cookie. Evaluation actors return ready-to-use tokens.

### Error format
All errors use one format: \`{ "success": false, "message": "...", "error": { "code": "..." } }\`.

### Real-time tracking
Connect Socket.IO with the same JWT (\`auth.token\` or cookie). Emit \`track:subscribe\` with \`{ orderId }\`; the server validates ownership and joins the order room. Events: \`tracking:snapshot\`, \`order:update\`, \`rider:location\`. Riders emit \`rider:subscribe\` for \`offer:new\`/\`offer:accepted\`; admins emit \`admin:subscribe\` for \`dispatch:update\`.

### Order lifecycle
\`PLACED -> ACCEPTED -> READY -> PICKED_UP -> DELIVERED\`. A verified \`payment.succeeded\` webhook moves PLACED to ACCEPTED. Cancellation is allowed only before pickup (customer: PLACED/ACCEPTED; restaurant: PLACED/ACCEPTED/READY; admin: PLACED/ACCEPTED/READY) and never after pickup or delivery.`,
  },
  servers: [{ url: 'http://localhost:5000', description: 'Local development' }],
  tags: [
    { name: 'Public' },
    { name: 'Auth' },
    { name: 'Restaurants' },
    { name: 'Orders' },
    { name: 'Riders' },
    { name: 'Payments' },
    { name: 'AI Support' },
    { name: 'Admin' },
    { name: 'Evaluation' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      cookieAuth: { type: 'apiKey', in: 'cookie', name: 'tomato_token' },
    },
    schemas: {
      Success: {
        type: 'object',
        properties: { success: { type: 'boolean', example: true }, message: { type: 'string' } },
        required: ['success'],
      },
      Error: {
        type: 'object',
        required: ['success', 'message', 'error'],
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string', example: 'Request validation failed' },
          error: {
            type: 'object',
            required: ['code'],
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              details: { type: 'array', items: { type: 'object' } },
            },
          },
        },
      },
      Location: {
        type: 'object',
        required: ['lat', 'lng'],
        properties: { lat: { type: 'number', example: 9.9252 }, lng: { type: 'number', example: 78.1198 } },
        description: 'The aliases latitude/longitude are also accepted on input.',
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'string' }, name: { type: 'string' }, email: { type: 'string' },
          phone: { type: 'string' }, role: { type: 'string', enum: ['customer', 'restaurant', 'rider', 'admin'] },
          isActive: { type: 'boolean' }, createdAt: { type: 'string', format: 'date-time' },
        },
      },
      AuthResponse: {
        allOf: [
          ref('Success'),
          {
            type: 'object',
            properties: {
              token: { type: 'string' }, user: ref('User'), profile: { type: 'object', nullable: true },
            },
          },
        ],
      },
      RegisterRequest: {
        type: 'object',
        required: ['name', 'email', 'password', 'role'],
        properties: {
          name: { type: 'string', example: 'Asha Kumar' },
          email: { type: 'string', format: 'email', example: 'asha@example.com' },
          password: { type: 'string', minLength: 8, example: 'Password123', description: 'At least 8 characters with a letter and a number.' },
          phone: { type: 'string', example: '+91 98765 43210' },
          role: { type: 'string', enum: ['customer', 'restaurant', 'rider'], description: 'Admin registration is not allowed.' },
          restaurantName: { type: 'string', description: 'Optional for restaurant role.' },
          restaurantAddress: { type: 'string' },
          location: ref('Location'),
          capacity: { type: 'integer', minimum: 1, maximum: 20, description: 'Optional for rider role.' },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email', example: 'customer@tomato.com' },
          password: { type: 'string', example: 'Customer@12345' },
          role: { type: 'string', enum: ['customer', 'restaurant', 'rider'], description: 'Optional role check. Admin accounts must use /api/auth/admin/login.' },
        },
      },
      MenuItem: {
        type: 'object',
        properties: {
          id: { type: 'string' }, name: { type: 'string' }, description: { type: 'string' },
          price: { type: 'number', example: 249 }, category: { type: 'string' }, image: { type: 'string' },
          isAvailable: { type: 'boolean' },
        },
      },
      Restaurant: {
        type: 'object',
        properties: {
          id: { type: 'string' }, name: { type: 'string' }, cuisine: { type: 'string' }, address: { type: 'string' },
          location: ref('Location'), image: { type: 'string' }, rating: { type: 'number' }, deliveryFee: { type: 'number' },
          prepTimeMinutes: { type: 'integer' }, isAvailable: { type: 'boolean' }, menu: { type: 'array', items: ref('MenuItem') },
        },
      },
      OrderItemInput: {
        type: 'object',
        required: ['menuItemId', 'quantity'],
        properties: { menuItemId: { type: 'string', example: '65f000000000000000000001' }, quantity: { type: 'integer', minimum: 1, maximum: 50, example: 2 } },
      },
      CreateOrderRequest: {
        type: 'object',
        required: ['restaurantId', 'items', 'deliveryAddress', 'deliveryLocation'],
        properties: {
          restaurantId: { type: 'string' },
          items: { type: 'array', items: ref('OrderItemInput') },
          deliveryAddress: { type: 'string', example: '12 Lake View Road, Coimbatore' },
          deliveryLocation: ref('Location'),
          paymentMethod: { type: 'string', enum: ['mock'], default: 'mock' },
        },
      },
      Order: {
        type: 'object',
        properties: {
          id: { type: 'string' }, status: { type: 'string', enum: ['PLACED', 'ACCEPTED', 'READY', 'PICKED_UP', 'DELIVERED', 'CANCELLED'] },
          paymentStatus: { type: 'string', enum: ['pending', 'paid', 'failed', 'refunded'] },
          customerId: { type: 'string' }, restaurantId: { type: 'string' }, riderId: { type: 'string', nullable: true },
          items: { type: 'array', items: { type: 'object' } }, subtotal: { type: 'number' }, deliveryFee: { type: 'number' },
          tax: { type: 'number' }, total: { type: 'number' }, currency: { type: 'string' },
          deliveryAddress: { type: 'string' }, deliveryLocation: ref('Location'),
          estimatedDeliveryTime: { type: 'string', format: 'date-time' }, dispatchStatus: { type: 'string' },
          restaurant: { type: 'object', nullable: true }, rider: { type: 'object', nullable: true }, customer: { type: 'object', nullable: true },
          timeline: { type: 'array', items: { type: 'object' } }, createdAt: { type: 'string', format: 'date-time' },
        },
      },
      OrderResponse: {
        allOf: [
          ref('Success'),
          { type: 'object', properties: { id: { type: 'string' }, status: { type: 'string' }, total: { type: 'number' }, currency: { type: 'string' }, order: ref('Order') } },
        ],
      },
      StatusUpdateRequest: {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['ACCEPTED', 'READY', 'PICKED_UP', 'DELIVERED', 'CANCELLED'] },
          reason: { type: 'string', description: 'Required for audit clarity when cancelling.' },
        },
      },
      AvailabilityRequest: {
        type: 'object',
        required: ['availability'],
        properties: {
          availability: { type: 'string', enum: ['online', 'offline'] },
          latitude: { type: 'number', description: 'Required to go online without a recent location.' },
          longitude: { type: 'number' },
        },
      },
      LocationPing: {
        type: 'object',
        required: ['latitude', 'longitude'],
        properties: {
          latitude: { type: 'number', minimum: -90, maximum: 90, example: 9.9252 },
          longitude: { type: 'number', minimum: -180, maximum: 180, example: 78.1198 },
          timestamp: { type: 'string', format: 'date-time', description: 'Optional client timestamp. Server receipt time is used for silence detection.' },
        },
      },
      Offer: {
        type: 'object',
        properties: {
          offer_id: { type: 'string' }, order_id: { type: 'string' }, status: { type: 'string' },
          expiresAt: { type: 'string', format: 'date-time' }, secondsRemaining: { type: 'integer' },
          distanceKm: { type: 'number' }, etaMinutes: { type: 'integer' },
          restaurant: { type: 'object' }, restaurantLocation: ref('Location'), deliveryLocation: ref('Location'),
          destination: { type: 'object' }, items: { type: 'array', items: { type: 'object' } },
        },
      },
      OfferListResponse: {
        allOf: [
          ref('Success'),
          { type: 'object', properties: { offers: { type: 'array', items: ref('Offer') }, serverTime: { type: 'string', format: 'date-time' } } },
        ],
      },
      WebhookEvent: {
        type: 'object',
        required: ['id', 'type', 'data'],
        properties: {
          id: { type: 'string', example: 'evt_123456' },
          type: { type: 'string', enum: ['payment.succeeded', 'payment.failed', 'payment.refunded'], example: 'payment.succeeded' },
          data: {
            type: 'object',
            required: ['orderId', 'amount'],
            properties: {
              orderId: { type: 'string' },
              amount: { type: 'number', example: 487.95, description: 'Must equal the server-side order total.' },
              currency: { type: 'string', example: 'INR' },
              paymentStatus: { type: 'string', example: 'paid' },
            },
          },
        },
      },
      SupportRequest: {
        type: 'object',
        required: ['question'],
        properties: {
          question: { type: 'string', maxLength: 1000, example: 'Where is my order?' },
          orderId: { type: 'string', description: 'Optional. If omitted, the latest active order (or latest order) is used.' },
        },
      },
      SupportResponse: {
        allOf: [
          ref('Success'),
          {
            type: 'object',
            properties: {
              answer: { type: 'string' }, source: { type: 'string', enum: ['gemini', 'gemini-mock', 'tool-fallback'] },
              grounded: { type: 'boolean' }, toolsUsed: { type: 'array', items: { type: 'string' } }, orderId: { type: 'string', nullable: true },
              data: { type: 'object', nullable: true, description: 'Verified tool facts used to ground the answer.' },
            },
          },
        ],
      },
      DelayClassification: {
        type: 'object',
        properties: {
          id: { type: 'string' }, orderId: { type: 'string' }, reason: { type: 'string' }, confidence: { type: 'number' },
          explanation: { type: 'string' }, source: { type: 'string', enum: ['gemini', 'fallback'] }, delayMinutes: { type: 'number' },
        },
      },
    },
  },
  paths: {
    '/api/health': {
      get: op('Public', 'Health check', {
        security: 'public',
        description: 'Reports API uptime and MongoDB/Redis connectivity. Returns 503 when a dependency is unavailable.',
        successSchema: { type: 'object', properties: { success: { type: 'boolean' }, status: { type: 'string' }, services: { type: 'object' } } },
        errors: [['503', 'Degraded: database or Redis unavailable']],
      }),
    },
    '/api/public/stats': {
      get: op('Public', 'Real platform statistics', {
        security: 'public',
        description: 'Counts from MongoDB for the public landing page. No fabricated values.',
        successSchema: { type: 'object', properties: { success: { type: 'boolean' }, stats: { type: 'object', properties: { deliveredOrders: { type: 'integer' }, totalOrders: { type: 'integer' }, activeRiders: { type: 'integer' }, partnerRestaurants: { type: 'integer' }, customers: { type: 'integer' }, averageDeliveryTimeMinutes: { type: 'number', nullable: true }, city: { type: 'string' }, updatedAt: { type: 'string', format: 'date-time' } } } } },
      }),
    },

    /* ---------------- Auth ---------------- */
    '/api/auth/register': {
      post: op('Auth', 'Register a customer, restaurant or rider', {
        security: 'public', body: ref('RegisterRequest'), successStatus: '201', successSchema: ref('AuthResponse'),
        description: 'Hashes the password with bcryptjs, creates the role profile, sets an httpOnly cookie and returns a JWT. The admin role is rejected.',
        errors: [['400', 'Validation error'], ['409', 'Email already registered (EMAIL_EXISTS)']],
      }),
    },
    '/api/auth/login': {
      post: op('Auth', 'Login as customer, restaurant or rider', {
        security: 'public', body: ref('LoginRequest'), successSchema: ref('AuthResponse'),
        description: 'Returns a JWT and sets the httpOnly tomato_token cookie. Admin accounts must use /api/auth/admin/login.',
        errors: [['400', 'Validation error'], ['401', 'INVALID_CREDENTIALS'], ['403', 'ACCOUNT_DISABLED, ROLE_MISMATCH or ADMIN_USE_ADMIN_LOGIN']],
      }),
    },
    '/api/auth/admin/login': {
      post: op('Auth', 'Admin login', {
        security: 'public', body: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string', example: 'admin@tomato.com' }, password: { type: 'string' } } },
        successSchema: ref('AuthResponse'), errors: [['400', 'Validation error'], ['401', 'INVALID_CREDENTIALS'], ['403', 'ADMIN_ONLY or ACCOUNT_DISABLED']],
      }),
    },
    '/api/auth/me': {
      get: op('Auth', 'Get the current user and role profile', { successSchema: { type: 'object', properties: { success: { type: 'boolean' }, user: ref('User'), profile: { type: 'object', nullable: true } } }, errors: userErrors }),
      patch: op('Auth', 'Update name and phone', {
        body: { type: 'object', properties: { name: { type: 'string' }, phone: { type: 'string' } } },
        successSchema: { allOf: [ref('Success'), { type: 'object', properties: { user: ref('User'), profile: { type: 'object', nullable: true } } }] }, errors: userErrors,
      }),
    },
    '/api/auth/me/password': {
      patch: op('Auth', 'Change password', {
        body: { type: 'object', required: ['currentPassword', 'newPassword'], properties: { currentPassword: { type: 'string' }, newPassword: { type: 'string', minLength: 8 } } },
        errors: [...userErrors, ['400', 'Current password is incorrect or new password fails validation']],
      }),
    },
    '/api/auth/logout': {
      post: op('Auth', 'Logout', { security: 'public', description: 'Clears the httpOnly session cookie. Clients using bearer tokens must also discard their token.', errors: [['500', 'Internal server error']] }),
    },

    /* ---------------- Restaurants ---------------- */
    '/api/restaurants': {
      get: op('Restaurants', 'Browse restaurants', {
        security: 'public',
        query: [queryParam('page', '', { type: 'integer', default: 1 }), queryParam('limit', '', { type: 'integer', default: 12, maximum: 50 }), queryParam('search', 'Name, cuisine, address or menu item'), queryParam('cuisine'), queryParam('available', '', { type: 'boolean' }), queryParam('sort', 'rating | newest | delivery_fee')],
        successSchema: { allOf: [ref('Success'), { type: 'object', properties: { restaurants: { type: 'array', items: ref('Restaurant') }, pagination: { type: 'object' } } }] },
      }),
    },
    '/api/restaurants/{id}': {
      get: op('Restaurants', 'Get a restaurant and its menu', { security: 'public', params: [pathParam('id')], successSchema: { allOf: [ref('Success'), { type: 'object', properties: { restaurant: ref('Restaurant') } }] }, errors: [['400', 'Invalid id'], ['404', 'RESTAURANT_NOT_FOUND']] }),
    },
    '/api/restaurants/me': {
      get: op('Restaurants', 'Get my restaurant profile', { security: 'restaurant', successSchema: { allOf: [ref('Success'), { type: 'object', properties: { restaurant: ref('Restaurant') } }] }, errors: userErrors }),
      patch: op('Restaurants', 'Update my restaurant', {
        security: 'restaurant',
        body: { type: 'object', properties: { name: { type: 'string' }, phone: { type: 'string' }, address: { type: 'string' }, location: ref('Location'), cuisine: { type: 'string' }, image: { type: 'string' }, deliveryFee: { type: 'number' }, prepTimeMinutes: { type: 'integer' }, isAvailable: { type: 'boolean' } } },
        successSchema: { allOf: [ref('Success'), { type: 'object', properties: { restaurant: ref('Restaurant') } }] }, errors: userErrors,
      }),
    },
    '/api/restaurants/me/analytics': {
      get: op('Restaurants', 'Restaurant analytics', { security: 'restaurant', description: 'Status counts, today\'s revenue, 7-day revenue trend, status breakdown and top items.', errors: userErrors }),
    },
    '/api/restaurants/me/menu': {
      post: op('Restaurants', 'Add a menu item', {
        security: 'restaurant',
        body: { type: 'object', required: ['name', 'price'], properties: { name: { type: 'string' }, description: { type: 'string' }, price: { type: 'number' }, category: { type: 'string' }, image: { type: 'string' }, isAvailable: { type: 'boolean' } } },
        successStatus: '201', successSchema: { allOf: [ref('Success'), { type: 'object', properties: { item: ref('MenuItem'), restaurant: ref('Restaurant') } }] }, errors: userErrors,
      }),
    },
    '/api/restaurants/me/menu/{itemId}': {
      patch: op('Restaurants', 'Update a menu item', {
        security: 'restaurant', params: [pathParam('itemId')],
        body: { type: 'object', properties: { name: { type: 'string' }, description: { type: 'string' }, price: { type: 'number' }, category: { type: 'string' }, image: { type: 'string' }, isAvailable: { type: 'boolean' } } },
        successSchema: { allOf: [ref('Success'), { type: 'object', properties: { item: ref('MenuItem'), restaurant: ref('Restaurant') } }] }, errors: [...userErrors, ['404', 'MENU_ITEM_NOT_FOUND']],
      }),
      delete: op('Restaurants', 'Delete a menu item', { security: 'restaurant', params: [pathParam('itemId')], errors: [...userErrors, ['404', 'MENU_ITEM_NOT_FOUND']] }),
    },

    /* ---------------- Orders ---------------- */
    '/api/orders': {
      post: op('Orders', 'Place an order', {
        security: 'customer',
        headers: [headerParam('Idempotency-Key', 'Unique request id. Repeating the same key and customer returns the original order.', true)],
        body: ref('CreateOrderRequest'), successStatus: '201', successSchema: ref('OrderResponse'),
        description: 'Customer only. The server prices items from the restaurant menu, creates a PLACED order with payment pending and reserves the idempotency key. A replay returns 200 with the original order and idempotentReplay=true. No dispatch runs here.',
        errors: [['200', 'Idempotent replay: existing order returned'], ['400', 'Validation error, missing Idempotency-Key or menu item mismatch'], ['403', 'Customer role required'], ['404', 'RESTAURANT_NOT_FOUND'], ['409', 'RESTAURANT_CLOSED or MENU_ITEM_UNAVAILABLE']],
      }),
      get: op('Orders', 'List orders (role scoped)', {
        description: 'Customers see their own orders, restaurants see their orders, riders see assigned orders, admins see all orders.',
        query: [queryParam('page', '', { type: 'integer', default: 1 }), queryParam('limit', '', { type: 'integer', default: 20, maximum: 100 }), queryParam('status', '', { type: 'string', enum: ['PLACED', 'ACCEPTED', 'READY', 'PICKED_UP', 'DELIVERED', 'CANCELLED'] }), queryParam('paymentStatus', '', { type: 'string', enum: ['pending', 'paid', 'failed', 'refunded'] }), queryParam('search', 'Order id, delivery address, customer or restaurant (admin/restaurant)'), queryParam('sort', 'newest | oldest | total_desc | total_asc')],
        successSchema: { allOf: [ref('Success'), { type: 'object', properties: { orders: { type: 'array', items: ref('Order') }, pagination: { type: 'object' } } }] }, errors: userErrors,
      }),
    },
    '/api/orders/{id}': {
      get: op('Orders', 'Get order details', { params: [pathParam('id')], successSchema: ref('OrderResponse'), description: 'Only the owning customer, owning restaurant, assigned rider or an admin may read an order.', errors: [...userErrors, ['404', 'ORDER_NOT_FOUND']] }),
    },
    '/api/orders/{id}/status': {
      post: op('Orders', 'Transition order status', {
        params: [pathParam('id')], body: ref('StatusUpdateRequest'), successSchema: ref('OrderResponse'),
        description: 'Legal path: PLACED -> ACCEPTED -> READY -> PICKED_UP -> DELIVERED. ACCEPTED and READY require paymentStatus=paid. Restaurant/admin performs ACCEPTED and READY. The assigned rider performs PICKED_UP and DELIVERED. READY atomically marks the order and enqueues a BullMQ dispatch job; rider selection never runs in this request. Cancellation before pickup follows role rules; cancellation after pickup is rejected (CANCELLATION_NOT_ALLOWED).',
        errors: [...userErrors, ['404', 'ORDER_NOT_FOUND'], ['409', 'ILLEGAL_TRANSITION, PAYMENT_REQUIRED, CANCELLATION_NOT_ALLOWED, NO_RIDER_ASSIGNED or CONCURRENT_UPDATE']],
      }),
    },
    '/api/orders/{id}/cancel': {
      post: op('Orders', 'Cancel an order', {
        params: [pathParam('id')], body: { type: 'object', properties: { reason: { type: 'string' } } }, successSchema: ref('OrderResponse'),
        description: 'Customer may cancel PLACED/ACCEPTED. Restaurant may cancel PLACED/ACCEPTED/READY. Admin may cancel PLACED/ACCEPTED/READY. Never allowed for PICKED_UP or DELIVERED. Paid cancellations set paymentStatus=refunded and release rider capacity.',
        errors: [...userErrors, ['404', 'ORDER_NOT_FOUND'], ['409', 'ILLEGAL_TRANSITION or CANCELLATION_NOT_ALLOWED']],
      }),
    },
    '/api/orders/{id}/track': {
      get: op('Orders', 'Get live tracking snapshot', {
        params: [pathParam('id')],
        description: 'Ownership validated. Returns order status, assigned rider, rider location, restaurant/customer points, route points and an ETA that is explicitly marked as an estimate. Subscribe to Socket.IO room events for 5-second rider updates.',
        successSchema: { allOf: [ref('Success'), { type: 'object', properties: { tracking: { type: 'object' }, status: { type: 'string' }, riderLocation: { allOf: [ref('Location'), { nullable: true }] }, route: { type: 'array', items: ref('Location') }, etaMinutes: { type: 'integer' }, estimatedArrival: { type: 'string', format: 'date-time', nullable: true }, etaIsEstimate: { type: 'boolean', example: true }, etaNote: { type: 'string' } } }] },
        errors: [...userErrors, ['404', 'ORDER_NOT_FOUND or TRACKING_FORBIDDEN']],
      }),
    },

    /* ---------------- Riders ---------------- */
    '/api/riders/me': {
      get: op('Riders', 'Rider profile and dashboard cards', {
        security: 'rider',
        successSchema: { allOf: [ref('Success'), { type: 'object', properties: { rider: { type: 'object' }, stats: { type: 'object', properties: { todayDeliveries: { type: 'integer' }, completedDeliveries: { type: 'integer' }, activeDeliveries: { type: 'integer' }, availableCapacity: { type: 'integer' }, pendingOffers: { type: 'integer' } } } } }] }, errors: userErrors,
      }),
    },
    '/api/riders/me/availability': {
      patch: op('Riders', 'Go online or offline', {
        security: 'rider', body: ref('AvailabilityRequest'),
        description: 'Going online stores the provided coordinates and lastLocationUpdate. Without recent coordinates, location is required (LOCATION_REQUIRED). A background sweep marks online riders offline after 60 seconds without a location ping.',
        errors: [...userErrors, ['400', 'LOCATION_REQUIRED or INVALID_COORDINATES']],
      }),
    },
    '/api/riders/me/active-delivery': {
      get: op('Riders', 'Active deliveries for the logged-in rider', { security: 'rider', description: 'Orders in READY (pickup pending) or PICKED_UP assigned to this rider.', errors: userErrors }),
    },
    '/api/riders/{id}/location': {
      post: op('Riders', 'Send a rider location ping', {
        security: 'rider', params: [pathParam('id', 'Rider profile id (not user id)')], body: ref('LocationPing'),
        description: 'Call every 5 seconds while online. Updates the 2dsphere location and lastLocationUpdate, then pushes rider:location to tracking rooms of active orders. Rider token must own the profile; admin tokens are also accepted.',
        successSchema: { allOf: [ref('Success'), { type: 'object', properties: { riderId: { type: 'string' }, location: { type: 'object', properties: { latitude: { type: 'number' }, longitude: { type: 'number' } } }, lastLocationUpdate: { type: 'string', format: 'date-time' } } }] },
        errors: [...userErrors, ['400', 'INVALID_COORDINATES or INVALID_TIMESTAMP'], ['404', 'RIDER_NOT_FOUND']],
      }),
    },
    '/api/riders/{id}/offers': {
      get: op('Riders', 'List pending offers for a rider', {
        security: 'rider', params: [pathParam('id')], successSchema: ref('OfferListResponse'),
        description: 'Returns only pending, unexpired offers. Each offer includes offer_id, order_id, restaurant pickup, delivery destination, distances, estimated duration and secondsRemaining.',
        errors: [...userErrors, ['404', 'RIDER_NOT_FOUND']],
      }),
    },
    '/api/riders/{id}/offers/{offerId}/accept': {
      post: op('Riders', 'Accept a dispatch offer', {
        security: 'rider', params: [pathParam('id'), pathParam('offerId')],
        description: 'Atomically reserves rider capacity (activeOrders < capacity, online), claims the order with riderId=null, and flips the offer from pending to accepted only if unexpired. Repeating an already accepted offer by the same rider is idempotent and does not consume extra capacity. An expired offer cannot be accepted (OFFER_EXPIRED). A full rider gets RIDER_AT_CAPACITY. Another rider cannot accept this offer (OFFER_FORBIDDEN).',
        successSchema: { allOf: [ref('Success'), { type: 'object', properties: { alreadyAccepted: { type: 'boolean' }, order_id: { type: 'string' }, offer_id: { type: 'string' }, status: { type: 'string' }, order: ref('Order'), offer: ref('Offer') } }] },
        errors: [...userErrors, ['404', 'OFFER_NOT_FOUND or RIDER_NOT_FOUND'], ['409', 'OFFER_EXPIRED, OFFER_NOT_ACTIVE, RIDER_OFFLINE, RIDER_AT_CAPACITY, ORDER_ALREADY_ASSIGNED or ORDER_NOT_ASSIGNABLE']],
      }),
    },
    '/api/riders/{id}/offers/{offerId}/reject': {
      post: op('Riders', 'Reject a dispatch offer', {
        security: 'rider', params: [pathParam('id'), pathParam('offerId')],
        description: 'Marks the offer rejected and enqueues the next dispatch attempt. A rider is not offered the same order again.',
        errors: [...userErrors, ['404', 'OFFER_NOT_FOUND'], ['409', 'OFFER_EXPIRED or OFFER_NOT_ACTIVE']],
      }),
    },

    /* ---------------- Payments ---------------- */
    '/api/payments/webhook': {
      post: op('Payments', 'Payment provider webhook', {
        security: 'public', rawBody: { schema: ref('WebhookEvent') },
        headers: [
          headerParam('X-Signature', 'Format: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>', true, { type: 'string', example: 't=1766745600,v1=<hex>' }),
          headerParam('Content-Type', 'Must be application/json so the raw exact bytes are captured.', true, { type: 'string', example: 'application/json' }),
        ],
        successSchema: { allOf: [ref('Success'), { type: 'object', properties: { received: { type: 'boolean' }, duplicate: { type: 'boolean' }, eventId: { type: 'string' }, orderId: { type: 'string' }, orderStatus: { type: 'string' }, paymentStatus: { type: 'string' }, accepted: { type: 'boolean' } } }] },
        description: `Verifies HMAC-SHA256 over the exact raw request body and rejects timestamps outside WEBHOOK_TOLERANCE_SECONDS (default 300s). Processed event ids are stored with a unique index; a repeated event id returns 200 with duplicate=true and is not applied again (replay-safe). A valid payment.succeeded event for the exact order amount marks the payment paid and moves the order PLACED -> ACCEPTED in the same flow. Forged signatures return INVALID_SIGNATURE; stale timestamps return WEBHOOK_TIMESTAMP_INVALID.

**Signing example (Node.js):**
\`\`\`js
const raw = JSON.stringify(payload)
const t = Math.floor(Date.now() / 1000)
const v1 = crypto.createHmac('sha256', WEBHOOK_SECRET).update(\`\${t}.\${raw}\`).digest('hex')
await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Signature': \`t=\${t},v1=\${v1}\` }, body: raw })
\`\`\``,
        errors: [['400', 'INVALID_PAYLOAD, INVALID_EVENT_ID, INVALID_ORDER_ID, AMOUNT_REQUIRED, AMOUNT_MISMATCH, CURRENCY_MISMATCH, WEBHOOK_TIMESTAMP_INVALID or INVALID_SIGNATURE_HEADER'], ['401', 'INVALID_SIGNATURE'], ['404', 'ORDER_NOT_FOUND'], ['409', 'Duplicate key race (retry safely)']],
      }),
    },
    '/api/payments/mock-checkout': {
      post: op('Payments', 'Pay an order with the server-side mock provider', {
        security: 'customer', body: { type: 'object', required: ['orderId'], properties: { orderId: { type: 'string' } } },
        description: 'The browser sends only orderId. The server builds a payment.succeeded event with the trusted stored amount, signs it with WEBHOOK_SECRET and runs the same verification pipeline as /webhook. Frontend-supplied amounts or statuses are never accepted.',
        successSchema: { allOf: [ref('Success'), { type: 'object', properties: { received: { type: 'boolean' }, alreadyPaid: { type: 'boolean' }, orderId: { type: 'string' }, orderStatus: { type: 'string' }, paymentStatus: { type: 'string' }, accepted: { type: 'boolean' } } }] },
        errors: [...userErrors, ['400', 'Validation error'], ['404', 'ORDER_NOT_FOUND'], ['409', 'ORDER_CANCELLED']],
      }),
    },
    '/api/payments/my': {
      get: op('Payments', 'Customer payment history', { security: 'customer', query: [queryParam('page', '', { type: 'integer' }), queryParam('limit', '', { type: 'integer' })], successSchema: { allOf: [ref('Success'), { type: 'object', properties: { payments: { type: 'array', items: { type: 'object' } }, pagination: { type: 'object' } } }] }, errors: userErrors }),
    },

    /* ---------------- AI Support ---------------- */
    '/api/support/ask': {
      post: op('AI Support', 'Ask Gemini customer support', {
        security: 'customer', body: ref('SupportRequest'), successSchema: ref('SupportResponse'),
        description: 'Customer only. Before calling Gemini, the backend runs application tools scoped to the authenticated customer: resolveCustomerOrder, getOrderDetails(orderId, customerId), getRiderLocation(orderId), getOrderTimeline(orderId) and calculateDeliveryETA(orderId). Gemini receives only this verified data and is instructed never to invent statuses, locations or ETAs. If a tool value is unavailable it says so. If GEMINI_API_KEY is absent or Gemini fails, a deterministic reply built only from tool data is returned with source=tool-fallback. Gemini is called only from the backend.',
        errors: [...userErrors, ['400', 'Validation error'], ['404', 'ORDER_NOT_FOUND (order id is not owned by this customer)'], ['429', 'RATE_LIMITED']],
      }),
    },

    /* ---------------- Admin ---------------- */
    '/api/admin/analytics': {
      get: op('Admin', 'Admin analytics cards and charts', {
        security: 'admin', description: 'Cards: total orders, active orders, completed orders, available/busy/offline riders, total revenue, average delivery time. Charts: orders per hour (last 24h), daily order trends (7d), revenue trends (14d), rider utilization, delivery completion rate and average delivery time (14d).',
        errors: adminErrors,
      }),
    },
    '/api/admin/live-dispatch': {
      get: op('Admin', 'Live dispatch map data', {
        security: 'admin', description: 'Active riders with effective status (available/busy/offline), restaurants, READY/PICKED_UP orders with destinations and pending offers with expiry times. Used with Socket.IO admin:subscribe for live updates.',
        errors: adminErrors,
      }),
    },
    '/api/admin/customers': {
      get: op('Admin', 'List and search customers', { security: 'admin', query: [queryParam('page', '', { type: 'integer' }), queryParam('limit', '', { type: 'integer' }), queryParam('search', 'Name, email or phone'), queryParam('active', '', { type: 'boolean' })], errors: adminErrors }),
    },
    '/api/admin/customers/{id}/status': {
      patch: op('Admin', 'Activate or deactivate a customer', { security: 'admin', params: [pathParam('id')], body: { type: 'object', required: ['isActive'], properties: { isActive: { type: 'boolean' } } }, errors: [...adminErrors, ['404', 'CUSTOMER_NOT_FOUND']] }),
    },
    '/api/admin/restaurants': {
      get: op('Admin', 'List and search restaurants with order stats', { security: 'admin', query: [queryParam('page', '', { type: 'integer' }), queryParam('limit', '', { type: 'integer' }), queryParam('search'), queryParam('available', '', { type: 'boolean' })], errors: adminErrors }),
    },
    '/api/admin/restaurants/{id}/status': {
      patch: op('Admin', 'Open/close a restaurant or toggle its owner account', { security: 'admin', params: [pathParam('id')], body: { type: 'object', properties: { isAvailable: { type: 'boolean' }, ownerActive: { type: 'boolean' } } }, errors: [...adminErrors, ['404', 'RESTAURANT_NOT_FOUND']] }),
    },
    '/api/admin/riders': {
      get: op('Admin', 'List riders with location, capacity and availability', { security: 'admin', query: [queryParam('page', '', { type: 'integer' }), queryParam('limit', '', { type: 'integer' }), queryParam('search'), queryParam('status', 'available | busy | offline')], errors: adminErrors }),
    },
    '/api/admin/riders/{id}': {
      patch: op('Admin', 'Update rider capacity, availability or account status', { security: 'admin', params: [pathParam('id')], body: { type: 'object', properties: { isActive: { type: 'boolean' }, capacity: { type: 'integer', minimum: 1, maximum: 20 }, availability: { type: 'string', enum: ['online', 'offline'] } } }, errors: [...adminErrors, ['404', 'RIDER_NOT_FOUND'], ['409', 'CAPACITY_BELOW_ACTIVE']] }),
    },
    '/api/admin/payments': {
      get: op('Admin', 'List payments with provider event ids and totals', { security: 'admin', query: [queryParam('page', '', { type: 'integer' }), queryParam('limit', '', { type: 'integer' }), queryParam('status', 'pending | paid | failed | refunded'), queryParam('search', 'Order id, customer name or email')], errors: adminErrors }),
    },
    '/api/admin/ai/operations': {
      get: op('Admin', 'AI operations panel data', { security: 'admin', description: 'Stored delay classifications, reason summary, 7-day delay history and recent orders. Gemini is used for classification when GEMINI_API_KEY is configured; otherwise a deterministic rule-based fallback labels the same operational features.', errors: adminErrors }),
    },
    '/api/admin/ai/classify': {
      post: op('Admin', 'Classify delayed orders now', { security: 'admin', description: 'Uses actual timestamps, dispatch attempts, offer outcomes, payment state and location freshness. Allowed reasons: Restaurant preparation delay, Rider unavailable, Traffic delay, Location issue, Payment delay, Other. Upserts DelayClassification records.', errors: adminErrors }),
    },
    '/api/admin/dispatch/{orderId}/retry': {
      post: op('Admin', 'Retry dispatch for a READY order', { security: 'admin', params: [pathParam('orderId')], body: { type: 'object', properties: { force: { type: 'boolean', description: 'Reset an exhausted dispatch policy and retry.', default: false } } }, errors: [...adminErrors, ['404', 'ORDER_NOT_FOUND'], ['409', 'ORDER_NOT_DISPATCHABLE, ORDER_NOT_READY, ORDER_ALREADY_ASSIGNED or DISPATCH_EXHAUSTED']] }),
    },
    '/api/admin/settings': {
      get: op('Admin', 'Read operational settings', { security: 'admin', description: 'Safe, read-only runtime configuration. Secrets are never returned.', errors: adminErrors }),
    },

    /* ---------------- Evaluation ---------------- */
    '/api/eval/actors': {
      post: op('Evaluation', 'Create evaluation actors', {
        security: 'public',
        body: { type: 'object', properties: { riders: { type: 'integer', example: 100 }, restaurants: { type: 'integer', example: 10 }, customers: { type: 'integer', example: 20 }, near: { type: 'object', properties: { lat: { type: 'number', example: 9.9252 }, lng: { type: 'number', example: 78.1198 } } }, rider_capacity: { type: 'integer', example: 2 } } },
        successStatus: '201',
        successSchema: { type: 'object', required: ['riders', 'restaurants', 'customers'], properties: { riders: { type: 'array', items: { type: 'object', properties: { id: { type: 'string', description: 'Rider profile id' }, token: { type: 'string', description: 'JWT for the rider user' }, capacity: { type: 'integer' } } } }, restaurants: { type: 'array', items: { type: 'object', properties: { id: { type: 'string', description: 'Restaurant id' }, token: { type: 'string', description: 'JWT for the restaurant owner' } } } }, customers: { type: 'array', items: { type: 'object', properties: { id: { type: 'string', description: 'Customer user id' }, token: { type: 'string', description: 'JWT for the customer' } } } } } },
        description: 'Enabled only when ENABLE_EVAL_ACTORS=true; otherwise returns 404 EVAL_DISABLED. Riders start online with fresh locations near `near` and empty capacity. Restaurants include a default menu (GET /api/restaurants/{id} to read menu item ids). Passwords are hashed and never returned.',
        errors: [['400', 'Validation error'], ['404', 'EVAL_DISABLED when the hook is disabled']],
      }),
    },
  },
}
