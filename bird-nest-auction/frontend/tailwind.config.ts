import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#fef9ec',
          100: '#fdf0cc',
          200: '#fae08a',
          300: '#f6c84c',
          400: '#f2b024',
          500: '#e8900c',
          600: '#cc6c07',
          700: '#a84e09',
          800: '#8a3d0f',
          900: '#733311',
        },
      },
    },
  },
  plugins: [],
};
export default config;
