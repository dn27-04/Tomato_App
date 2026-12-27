import { beforeAll, afterAll, test, expect } from '@jest/globals'
import User from '../models/User.js'
import { setupTestEnv, teardownTestEnv, unique, auth } from './helpers/helpers.js'

let ctx

beforeAll(async () => {
  ctx = await setupTestEnv()
})

afterAll(async () => {
  await teardownTestEnv(ctx)
})

test('customer registration and login work, passwords are hashed and never exposed', async () => {
  const { request } = ctx
  const email = `${unique('cust')}@example.com`
  const register = await request.post('/api/auth/register').send({
    name: 'Asha Kumar',
    email: email.toUpperCase(),
    password: 'Password123',
    phone: '+91 98765 43210',
    role: 'customer',
    isActive: false,
  })
  expect(register.status).toBe(201)
  expect(register.body.success).toBe(true)
  expect(register.body.token).toBeTruthy()
  expect(register.body.user.email).toBe(email)
  expect(register.body.user.role).toBe('customer')
  expect(register.body.user.password).toBeUndefined()
  expect(JSON.stringify(register.body)).not.toContain('Password123')

  const stored = await User.findOne({ email }).select('+password')
  expect(stored.password).not.toBe('Password123')
  expect(stored.password.startsWith('$2')).toBe(true)

  const login = await request.post('/api/auth/login').send({ email, password: 'Password123', role: 'customer' })
  expect(login.status).toBe(200)
  expect(login.body.token).toBeTruthy()
  expect(login.body.user.password).toBeUndefined()
  expect(login.headers['set-cookie'].join(';')).toContain('tomato_token=')
  expect(login.headers['set-cookie'].join(';').toLowerCase()).toContain('httponly')

  const wrong = await request.post('/api/auth/login').send({ email, password: 'WrongPassword1' })
  expect(wrong.status).toBe(401)
  expect(wrong.body).toEqual({
    success: false,
    message: 'Invalid email or password',
    error: { code: 'INVALID_CREDENTIALS' },
  })

  const duplicate = await request.post('/api/auth/register').send({
    name: 'Another User',
    email,
    password: 'Password123',
    role: 'customer',
  })
  expect(duplicate.status).toBe(409)
  expect(duplicate.body.error.code).toBe('EMAIL_EXISTS')

  const weak = await request.post('/api/auth/register').send({
    name: 'Weak Password',
    email: `${unique('weak')}@example.com`,
    password: 'short',
    role: 'customer',
  })
  expect(weak.status).toBe(400)
  expect(weak.body.error.code).toBe('VALIDATION_ERROR')

  const adminAttempt = await request.post('/api/auth/register').send({
    name: 'Sneaky Admin',
    email: `${unique('sneak')}@example.com`,
    password: 'Password123',
    role: 'admin',
  })
  expect(adminAttempt.status).toBe(400)
  expect(adminAttempt.body.error.code).toBe('VALIDATION_ERROR')

  const roleMismatch = await request.post('/api/auth/login').send({ email, password: 'Password123', role: 'restaurant' })
  expect(roleMismatch.status).toBe(403)
  expect(roleMismatch.body.error.code).toBe('ROLE_MISMATCH')
})

test('restaurant and rider registration create their role profiles', async () => {
  const { request } = ctx
  const restaurantEmail = `${unique('rest')}@example.com`
  const restaurant = await request.post('/api/auth/register').send({
    name: 'Meera Nair',
    email: restaurantEmail,
    password: 'Password123',
    role: 'restaurant',
    restaurantName: 'Test Kitchen',
    restaurantAddress: '18 Race Course Road, Coimbatore',
  })
  expect(restaurant.status).toBe(201)
  expect(restaurant.body.profile.id).toBeTruthy()
  expect(restaurant.body.profile.name).toBe('Test Kitchen')
  expect(restaurant.body.profile.location).toBeTruthy()

  const rider = await request.post('/api/auth/register').send({
    name: 'Karthik Raja',
    email: `${unique('rider')}@example.com`,
    password: 'Password123',
    role: 'rider',
    capacity: 4,
  })
  expect(rider.status).toBe(201)
  expect(rider.body.profile.capacity).toBe(4)
  expect(rider.body.profile.availability).toBe('offline')
  expect(rider.body.profile.activeOrders).toBe(0)
})

test('admin authentication is separate and rejects non-admin accounts', async () => {
  const { request } = ctx
  const email = 'admin-test@tomato.com'
  await User.create({ name: 'Tomato Administrator', email, password: 'Admin@12345', role: 'admin' })

  const admin = await request.post('/api/auth/admin/login').send({ email, password: 'Admin@12345' })
  expect(admin.status).toBe(200)
  expect(admin.body.user.role).toBe('admin')
  expect(admin.body.token).toBeTruthy()

  const me = await request.get('/api/auth/me').set(auth(admin.body.token))
  expect(me.status).toBe(200)
  expect(me.body.user.role).toBe('admin')

  const normalEndpoint = await request.post('/api/auth/login').send({ email, password: 'Admin@12345' })
  expect(normalEndpoint.status).toBe(403)
  expect(normalEndpoint.body.error.code).toBe('ADMIN_USE_ADMIN_LOGIN')

  const customerEmail = `${unique('notadmin')}@example.com`
  await request.post('/api/auth/register').send({ name: 'Not Admin', email: customerEmail, password: 'Password123', role: 'customer' })
  const customerAtAdmin = await request.post('/api/auth/admin/login').send({ email: customerEmail, password: 'Password123' })
  expect(customerAtAdmin.status).toBe(403)
  expect(customerAtAdmin.body.error.code).toBe('ADMIN_ONLY')

  const badAdmin = await request.post('/api/auth/admin/login').send({ email, password: 'WrongPass123' })
  expect(badAdmin.status).toBe(401)
  expect(badAdmin.body.error.code).toBe('INVALID_CREDENTIALS')
})

test('JWT validation, expiry handling, deactivation and logout cookie clearing', async () => {
  const { request } = ctx
  const email = `${unique('jwt')}@example.com`
  const register = await request.post('/api/auth/register').send({ name: 'JWT User', email, password: 'Password123', role: 'customer' })
  const token = register.body.token

  const me = await request.get('/api/auth/me').set(auth(token))
  expect(me.status).toBe(200)
  expect(me.body.user.email).toBe(email)

  const missing = await request.get('/api/auth/me')
  expect(missing.status).toBe(401)
  expect(missing.body.error.code).toBe('UNAUTHORIZED')

  const malformed = await request.get('/api/auth/me').set('Authorization', 'Bearer not.a.jwt')
  expect(malformed.status).toBe(401)
  expect(malformed.body.error.code).toBe('INVALID_TOKEN')

  const tampered = `${token.slice(0, -3)}abc`
  const tamperedResponse = await request.get('/api/auth/me').set(auth(tampered))
  expect(tamperedResponse.status).toBe(401)

  // Cookie authentication works too.
  const cookieMe = await request.get('/api/auth/me').set('Cookie', `tomato_token=${token}`)
  expect(cookieMe.status).toBe(200)

  const logout = await request.post('/api/auth/logout').set(auth(token))
  expect(logout.status).toBe(200)
  expect(logout.headers['set-cookie'].join(';')).toMatch(/tomato_token=;/)

  await User.updateOne({ email }, { $set: { isActive: false } })
  const disabled = await request.get('/api/auth/me').set(auth(token))
  expect(disabled.status).toBe(403)
  expect(disabled.body.error.code).toBe('ACCOUNT_DISABLED')
})

test('role-based authorization blocks cross-role access and protects admin APIs', async () => {
  const { request } = ctx
  const customer = await request.post('/api/auth/register').send({ name: 'Role Customer', email: `${unique('rolec')}@example.com`, password: 'Password123', role: 'customer' })
  const rider = await request.post('/api/auth/register').send({ name: 'Role Rider', email: `${unique('roler')}@example.com`, password: 'Password123', role: 'rider' })

  const customerAdmin = await request.get('/api/admin/analytics').set(auth(customer.body.token))
  expect(customerAdmin.status).toBe(403)
  expect(customerAdmin.body.error.code).toBe('ROLE_FORBIDDEN')

  const riderAdmin = await request.get('/api/admin/live-dispatch').set(auth(rider.body.token))
  expect(riderAdmin.status).toBe(403)

  const riderOrders = await request.get('/api/orders').set(auth(rider.body.token))
  expect(riderOrders.status).toBe(200)
  expect(riderOrders.body.orders).toEqual([])

  const customerRiderMe = await request.get('/api/riders/me').set(auth(customer.body.token))
  expect(customerRiderMe.status).toBe(403)

  const adminAnalyticsWithoutToken = await request.get('/api/admin/analytics')
  expect(adminAnalyticsWithoutToken.status).toBe(401)
})
