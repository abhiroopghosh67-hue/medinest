/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'rgb(var(--mn-bg-canvas) / <alpha-value>)',
        card: 'rgb(var(--mn-bg-card) / <alpha-value>)',
        mint: {
          DEFAULT: 'rgb(var(--mn-accent-mint) / <alpha-value>)',
          strong: 'rgb(var(--mn-accent-mint-strong) / <alpha-value>)',
        },
        ink: {
          DEFAULT: 'rgb(var(--mn-text-primary) / <alpha-value>)',
          muted: 'rgb(var(--mn-text-secondary) / <alpha-value>)',
        },
        primary: {
          DEFAULT: 'rgb(var(--mn-primary) / <alpha-value>)',
          hover: 'rgb(var(--mn-primary-hover) / <alpha-value>)',
          deep: 'rgb(var(--mn-primary-deep) / <alpha-value>)',
        },
        success: 'rgb(var(--mn-success) / <alpha-value>)',
        warning: 'rgb(var(--mn-warning) / <alpha-value>)',
        danger: 'rgb(var(--mn-danger) / <alpha-value>)',
        line: 'rgb(var(--mn-border) / <alpha-value>)',
      },
      fontFamily: {
        sans: ['Inter', 'Manrope', 'system-ui', 'sans-serif'],
        display: ['Manrope', 'Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 2px 10px rgba(23, 44, 53, 0.05)',
        card: '0 4px 18px rgba(23, 44, 53, 0.06)',
      },
    },
  },
  plugins: [],
};
