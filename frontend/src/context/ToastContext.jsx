import { createContext } from 'react'

// Kept in a small file so AuthProvider and ToastProvider can share the context without a circular import.
export const ToastContext = createContext(null)
