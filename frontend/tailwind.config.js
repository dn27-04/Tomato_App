/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        tomato: {
          50: '#FFF1F0',
          100: '#FFE0DE',
          200: '#FFC5C1',
          300: '#FF9E98',
          400: '#F76A63',
          500: '#E53935',
          600: '#C62828',
          700: '#A11F1F',
          800: '#841E1E',
          900: '#6E1D1D',
        },
        navy: {
          50: '#F3F5F9',
          100: '#E5E9F1',
          200: '#CBD3E1',
          300: '#A3B0C8',
          400: '#7587A7',
          500: '#56698B',
          600: '#435372',
          700: '#37445D',
          800: '#2B364C',
          900: '#172033',
          950: '#0E1422',
        },
        success: '#16A34A',
        warning: '#F59E0B',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(23,32,51,0.04), 0 12px 32px -18px rgba(23,32,51,0.18)',
        lift: '0 24px 64px -24px rgba(23,32,51,0.28)',
        glow: '0 16px 40px -12px rgba(229,57,53,0.45)',
      },
      keyframes: {
        'fade-up': { '0%': { opacity: 0, transform: 'translateY(12px)' }, '100%': { opacity: 1, transform: 'translateY(0)' } },
        'slide-in': { '0%': { opacity: 0, transform: 'translateX(18px)' }, '100%': { opacity: 1, transform: 'translateX(0)' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        'pulse-ring': { '0%': { transform: 'scale(0.8)', opacity: 0.7 }, '100%': { transform: 'scale(2.4)', opacity: 0 } },
        float: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-8px)' } },
      },
      animation: {
        'fade-up': 'fade-up 0.45s cubic-bezier(0.22,1,0.36,1) both',
        'slide-in': 'slide-in 0.3s ease-out both',
        shimmer: 'shimmer 1.6s infinite',
        'pulse-ring': 'pulse-ring 1.8s ease-out infinite',
        float: 'float 5s ease-in-out infinite',
      },
    },
  },
  plugins: [],
}
