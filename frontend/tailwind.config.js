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
        obsidian: {
          900: '#06080f',
          800: '#0f172a',
          700: '#1e293b',
        },
        slate: {
          900: '#0f172a',
          800: '#1e293b',
          700: '#334155',
          600: '#475569',
          500: '#64748b',
          400: '#94a3b8',
          300: '#cbd5e1',
        },
        accent: {
          cyan: '#06b6d4',
          indigo: '#8b5cf6',
          emerald: '#10b981',
          amber: '#f59e0b',
          crimson: '#dc2626',
        },
        alert: {
          crimson: '#dc2626',
          pulsing: 'rgba(220, 38, 38, 0.1)',
        },
        crimson: {
          500: '#dc2626',
          400: '#f87171',
          300: '#fca5a5',
        },
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'ping-slow': 'ping 3s cubic-bezier(0, 0, 0.2, 1) infinite',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
    },
  },
  plugins: [],
}
