/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        orange: {
          50: '#FFF7ED',
          100: '#FFEDD5',
          200: '#FED7AA',
          300: 'var(--theme-accent-light, #93C5FD)',
          400: 'rgb(var(--theme-accent-hover-rgb, 96 165 250) / <alpha-value>)',
          500: 'rgb(var(--theme-accent-rgb, 59 130 246) / <alpha-value>)', // Dynamic Theme Accent
          600: 'rgb(var(--theme-accent-dark-rgb, 29 78 216) / <alpha-value>)',
          700: '#C2410C',
          800: '#9A3412',
          900: '#7C2D12',
          DEFAULT: 'rgb(var(--theme-accent-rgb, 59 130 246) / <alpha-value>)',
          light: 'var(--theme-accent-hover, #60A5FA)',
          glow: 'var(--theme-accent-glow, rgba(59, 130, 246, 0.35))',
          dark: 'var(--theme-accent-dark, #1D4ED8)'
        },
        dark: {
          base: 'rgb(var(--bg-base-rgb, 18 18 18) / <alpha-value>)',         // Level 0 Base background
          surface: 'rgb(var(--bg-surface-rgb, 24 24 24) / <alpha-value>)',   // Level 1 Cards & Panels
          card: 'rgb(var(--bg-card-rgb, 31 31 31) / <alpha-value>)',         // Level 2 Interactive cards
          elevated: 'rgb(var(--bg-elevated-rgb, 40 40 40) / <alpha-value>)', // Level 3 Popovers, Modals
          border: 'rgb(var(--border-main-rgb, 51 51 51) / <alpha-value>)',
          borderSubtle: 'rgb(var(--border-subtle-rgb, 34 34 34) / <alpha-value>)'
        },
        text: {
          main: 'rgb(var(--text-main-rgb, 255 255 255) / <alpha-value>)',
          sub: 'rgb(var(--text-sub-rgb, 179 179 179) / <alpha-value>)',
          muted: 'rgb(var(--text-muted-rgb, 124 124 124) / <alpha-value>)'
        }
      },
      boxShadow: {
        'dialog': 'rgba(0,0,0,0.6) 0px 8px 24px',
        'card': 'rgba(0,0,0,0.3) 0px 8px 8px',
        'glow-orange': '0 0 25px var(--theme-accent-glow, rgba(255, 122, 0, 0.45))',
        'glow-orange-sm': '0 0 12px var(--theme-accent-glow-sm, rgba(255, 122, 0, 0.35))',
        'inset-pill': 'rgb(18,18,18) 0px 1px 0px, rgb(60,60,60) 0px 0px 0px 1px inset'
      },
      fontFamily: {
        sans: ['Kanit', 'Prompt', 'Inter', 'system-ui', 'sans-serif'],
      }
    },
  },
  plugins: [],
}
