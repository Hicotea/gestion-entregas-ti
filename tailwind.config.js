/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        'brand-green': 'var(--brand-green)',
        'brand-green-dark': 'var(--brand-green-dark)',
        'brand-green-action': 'var(--brand-green-action)',
        'brand-black': 'var(--brand-black)',
        'eda-black': 'var(--eda-black)',
        'brand-green-50': 'var(--brand-green-50)',
        primary: {
          DEFAULT: 'var(--brand-green)',
          50: 'var(--primary-50)',
          100: 'var(--primary-100)',
          200: 'var(--primary-200)',
          300: 'var(--primary-300)',
          400: 'var(--primary-400)',
          500: 'var(--primary-500)',
          600: 'var(--primary-600)',
          700: 'var(--primary-700)',
          800: 'var(--primary-800)',
          900: 'var(--primary-900)',
        },
        'primary-container': 'var(--brand-green-action)',
        'primary-fixed': 'var(--brand-green-50)',
        'secondary-container': 'var(--brand-green-50)',
        surface: {
          DEFAULT: 'var(--bg-app)',
          card: 'var(--bg-card)',
          subtle: 'var(--bg-subtle)',
          muted: 'var(--bg-muted)',
        },
      },
      fontFamily: {
        display: ['var(--font-display)'],
        sans: ['var(--font-sans)'],
        mono: ['var(--font-mono)'],
      },
    },
  },
  plugins: [],
};
