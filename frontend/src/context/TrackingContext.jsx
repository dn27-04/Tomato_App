import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { SOCKET_URL } from '../services/api'
import { AuthContext } from './AuthContext'

export const TrackingContext = createContext(null)

const TRACK_EVENTS = ['tracking:snapshot', 'order:update', 'rider:location']

export function TrackingProvider({ children }) {
  const { user } = useContext(AuthContext)
  const [socket, setSocket] = useState(null)
  const [connected, setConnected] = useState(false)
  const [snapshot, setSnapshot] = useState(null)
  const [lastEvent, setLastEvent] = useState(null)
  const subscribedOrder = useRef(null)

  useEffect(() => {
    if (!user) {
      setSocket(null)
      setConnected(false)
      setSnapshot(null)
      return undefined
    }
    const s = io(SOCKET_URL, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    })
    const onConnect = () => {
      setConnected(true)
      if (user.role === 'rider') s.emit('rider:subscribe')
      if (user.role === 'admin') s.emit('admin:subscribe')
      if (subscribedOrder.current) s.emit('track:subscribe', { orderId: subscribedOrder.current })
    }
    const onDisconnect = () => setConnected(false)
    const onSnapshot = (data) => {
      if (!data?.orderId) return
      if (!subscribedOrder.current || String(data.orderId) === String(subscribedOrder.current)) {
        setSnapshot(data)
      }
    }
    const onAny = (event, payload) => setLastEvent({ event, payload, at: Date.now() })

    s.on('connect', onConnect)
    s.on('disconnect', onDisconnect)
    s.on('connect_error', () => setConnected(false))
    for (const event of TRACK_EVENTS) s.on(event, onSnapshot)
    s.onAny(onAny)
    setSocket(s)
    return () => {
      s.removeAllListeners()
      s.disconnect()
      setSocket(null)
      setConnected(false)
    }
  }, [user?._id, user?.role])

  const subscribeToOrder = useCallback(
    (orderId, onUpdate) => {
      if (!orderId || !socket) return () => {}
      subscribedOrder.current = String(orderId)
      const handler = (data) => {
        if (String(data?.orderId) !== String(orderId)) return
        setSnapshot(data)
        onUpdate?.(data)
      }
      for (const event of TRACK_EVENTS) socket.on(event, handler)
      const doSubscribe = () => {
        socket.emit('track:subscribe', { orderId: String(orderId) }, (ack) => {
          if (ack?.success && ack.data) {
            setSnapshot(ack.data)
            onUpdate?.(ack.data)
          }
        })
      }
      if (socket.connected) doSubscribe()
      else socket.once('connect', doSubscribe)
      return () => {
        for (const event of TRACK_EVENTS) socket.off(event, handler)
        socket.off('connect', doSubscribe)
        socket.emit('track:unsubscribe', { orderId: String(orderId) })
        if (subscribedOrder.current === String(orderId)) subscribedOrder.current = null
      }
    },
    [socket],
  )

  return (
    <TrackingContext.Provider
      value={{
        socket,
        connected,
        snapshot,
        setSnapshot,
        subscribeToOrder,
        lastEvent,
      }}
    >
      {children}
    </TrackingContext.Provider>
  )
}

export default TrackingProvider
