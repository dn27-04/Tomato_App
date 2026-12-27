import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './style.css'
import App from './App'
import { ThemeProvider } from './context/ThemeContext'
import { ToastProvider } from './components/Toast'
import { AuthProvider } from './context/AuthContext'
import { TrackingProvider } from './context/TrackingContext'
import { CartProvider } from './context/CartContext'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <TrackingProvider>
              <CartProvider>
                <App />
              </CartProvider>
            </TrackingProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  </React.StrictMode>,
)
