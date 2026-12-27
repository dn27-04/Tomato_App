import { Link, Navigate, Route, Routes } from 'react-router-dom'
import { Compass, Home } from 'lucide-react'
import ProtectedRoute from './components/ProtectedRoute'
import RoleBasedRoute from './components/RoleBasedRoute'
import DashboardLayout from './components/DashboardLayout'
import PageLoader from './components/Loading'
import { useAuth } from './hooks/useAuth'
import { roleHome } from './utils/routes'

import Landing from './pages/Landing'
import Login from './pages/Login'
import Register from './pages/Register'
import AdminLogin from './pages/AdminLogin'
import Profile from './pages/Profile'

import CustomerDashboard from './pages/customer/CustomerDashboard'
import Restaurants from './pages/customer/Restaurants'
import FoodMenu from './pages/customer/FoodMenu'
import Cart from './pages/customer/Cart'
import Checkout from './pages/customer/Checkout'
import OrderConfirmation from './pages/customer/OrderConfirmation'
import MyOrders from './pages/customer/MyOrders'
import OrderTracking from './pages/customer/OrderTracking'
import PaymentHistory from './pages/customer/PaymentHistory'
import CustomerSupport from './pages/customer/CustomerSupport'

import RestaurantDashboard from './pages/restaurant/RestaurantDashboard'
import RestaurantOrders from './pages/restaurant/RestaurantOrders'
import MenuManagement from './pages/restaurant/MenuManagement'
import RestaurantAnalytics from './pages/restaurant/RestaurantAnalytics'

import RiderDashboard from './pages/rider/RiderDashboard'
import RiderOffers from './pages/rider/RiderOffers'
import ActiveDelivery from './pages/rider/ActiveDelivery'
import DeliveryHistory from './pages/rider/DeliveryHistory'

import AdminDashboard from './pages/admin/AdminDashboard'
import LiveDispatch from './pages/admin/LiveDispatch'
import ManageOrders from './pages/admin/ManageOrders'
import ManageCustomers from './pages/admin/ManageCustomers'
import ManageRestaurants from './pages/admin/ManageRestaurants'
import ManageRiders from './pages/admin/ManageRiders'
import Payments from './pages/admin/Payments'
import AIOperations from './pages/admin/AIOperations'
import Analytics from './pages/admin/Analytics'
import Settings from './pages/admin/Settings'

function DashboardRedirect() {
  const { user, loading } = useAuth()
  if (loading) return <PageLoader label="Finding your workspace…" />
  if (!user) return <Navigate to="/login" replace />
  return <Navigate to={roleHome(user.role)} replace />
}

function NotFound() {
  const { user } = useAuth()
  const home = user ? roleHome(user.role) : '/'
  const homeLabel = user ? 'Go to my dashboard' : 'Back to home'
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] px-4 py-16">
      <div className="card w-full max-w-lg p-8 text-center sm:p-10">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-tomato-50 text-tomato-500 dark:bg-tomato-500/10 dark:text-tomato-300">
          <Compass size={28} />
        </span>
        <p className="mt-5 font-display text-5xl font-extrabold tracking-tight text-main">404</p>
        <h1 className="mt-2 font-display text-xl font-bold text-main">This page is off the menu</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted">
          The link may be old, or the page may have moved. Head back to the main page and continue from there.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          <Link to={home} className="btn btn-primary">
            <Home size={15} /> {homeLabel}
          </Link>
          {user && user.role !== 'admin' && (
            <Link to="/" className="btn btn-secondary">
              View public website
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}

export default function App() {
  return (
    <Routes>
      {/* Public pages */}
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/admin/login" element={<AdminLogin />} />

      {/* Signed-in workspace */}
      <Route element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          <Route path="/profile" element={<Profile />} />

          <Route element={<RoleBasedRoute role="customer" />}>
            <Route path="/customer" element={<CustomerDashboard />} />
            <Route path="/customer/restaurants" element={<Restaurants />} />
            <Route path="/customer/restaurants/:id" element={<FoodMenu />} />
            <Route path="/customer/cart" element={<Cart />} />
            <Route path="/customer/checkout" element={<Checkout />} />
            <Route path="/customer/orders" element={<MyOrders />} />
            <Route path="/customer/orders/:id/confirmation" element={<OrderConfirmation />} />
            <Route path="/customer/tracking" element={<OrderTracking />} />
            <Route path="/customer/tracking/:id" element={<OrderTracking />} />
            <Route path="/customer/payments" element={<PaymentHistory />} />
            <Route path="/customer/support" element={<CustomerSupport />} />
          </Route>

          <Route element={<RoleBasedRoute role="restaurant" />}>
            <Route path="/restaurant" element={<RestaurantDashboard />} />
            <Route path="/restaurant/orders" element={<RestaurantOrders />} />
            <Route path="/restaurant/history" element={<RestaurantOrders key="history" historyMode />} />
            <Route path="/restaurant/menu" element={<MenuManagement />} />
            <Route path="/restaurant/analytics" element={<RestaurantAnalytics />} />
          </Route>

          <Route element={<RoleBasedRoute role="rider" />}>
            <Route path="/rider" element={<RiderDashboard />} />
            <Route path="/rider/offers" element={<RiderOffers />} />
            <Route path="/rider/active" element={<ActiveDelivery />} />
            <Route path="/rider/history" element={<DeliveryHistory />} />
          </Route>

          <Route element={<RoleBasedRoute role="admin" />}>
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/admin/live-dispatch" element={<LiveDispatch />} />
            <Route path="/admin/orders" element={<ManageOrders />} />
            <Route path="/admin/customers" element={<ManageCustomers />} />
            <Route path="/admin/restaurants" element={<ManageRestaurants />} />
            <Route path="/admin/riders" element={<ManageRiders />} />
            <Route path="/admin/payments" element={<Payments />} />
            <Route path="/admin/ai-operations" element={<AIOperations />} />
            <Route path="/admin/analytics" element={<Analytics />} />
            <Route path="/admin/settings" element={<Settings />} />
          </Route>
        </Route>
      </Route>

      <Route path="/dashboard" element={<DashboardRedirect />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
