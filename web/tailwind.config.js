/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#FFF3F0',
          100: '#FFE2DA',
          200: '#FFC2B3',
          400: '#F45D3A',
          500: '#EA3E19',
          600: '#E83E18',
          700: '#C93210',
          800: '#A3270B',
        },
        steel: {
          50: '#F4F5F6',
          100: '#E5E7EB',
          200: '#D1D5DB',
          600: '#52565B',
          700: '#3D4043',
          800: '#2D3135',
          900: '#1F2226',
        },
      },
      fontFamily: {
        sans: ['"Inter"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
        display: ['"Barlow Condensed"', '"Inter"', 'sans-serif'],
      },
      minHeight: {
        'touch': '48px',
      },
      minWidth: {
        'touch': '48px',
      },
    },
  },
  plugins: [],
}

