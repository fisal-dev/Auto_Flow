/** @type {import('tailwindcss').Config} */
const color = (name) => `var(--${name})`;

export default {
  content: ['./index.html', './src/app/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: Object.fromEntries(
        ['bg', 'card', 'ink', 'ink2', 'line', 'track', 'seg', 'tint', 'hero', 'pill', 'ok', 'warn', 'info', 'glass'].map((n) => [n, color(n)]),
      ),
      fontFamily: { sans: ['Archivo', 'system-ui', 'sans-serif'] },
      transitionTimingFunction: { drawer: 'cubic-bezier(.32,.72,0,1)', out: 'cubic-bezier(.23,1,.32,1)' },
    },
  },
  plugins: [],
};
