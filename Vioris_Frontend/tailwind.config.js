/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#09090B',
        surface: '#111114',
        'surface-raised': '#18181C',
        'cyber-gold': '#F59E0B',
        'neon-profit': '#10B981',
      },
      fontFamily: {
        sans: ['Geist', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Geist', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['Geist Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      transitionTimingFunction: {
        ui: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
        enter: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      keyframes: {
        'radar-spin': {
          from: { transform: 'rotate(0deg)' },
          to: { transform: 'rotate(360deg)' },
        },
        'radar-spin-reverse': {
          from: { transform: 'rotate(360deg)' },
          to: { transform: 'rotate(0deg)' },
        },
        'pulse-ring': {
          '0%': { transform: 'scale(0.65)', opacity: '0.85' },
          '100%': { transform: 'scale(1.85)', opacity: '0' },
        },
        'haptic-jolt': {
          '0%, 100%': { transform: 'translate3d(0, 0, 0) scale(1)' },
          '20%': { transform: 'translate3d(-2px, 1px, 0) scale(0.99)' },
          '40%': { transform: 'translate3d(2px, -1px, 0) scale(0.995)' },
          '65%': { transform: 'translate3d(-1px, 1px, 0) scale(0.99)' },
          '85%': { transform: 'translate3d(1px, 0, 0) scale(1)' },
        },
        'panel-enter': {
          from: { opacity: '0', transform: 'translate3d(0, 8px, 0)' },
          to: { opacity: '1', transform: 'translate3d(0, 0, 0)' },
        },
      },
      animation: {
        'radar-spin': 'radar-spin 4.2s linear infinite',
        'radar-spin-reverse': 'radar-spin-reverse 9s linear infinite',
        'pulse-ring': 'pulse-ring 2.4s cubic-bezier(0.22, 1, 0.36, 1) infinite',
        'haptic-jolt': 'haptic-jolt 0.32s cubic-bezier(0.2, 0.8, 0.2, 1)',
        'panel-enter': 'panel-enter 0.36s cubic-bezier(0.22, 1, 0.36, 1) both',
      },
    },
  },
  plugins: [],
};
