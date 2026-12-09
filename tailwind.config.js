/** @type {import('tailwindcss').Config} */
const c = (v) => `rgb(var(--${v}) / <alpha-value>)`;
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"Inter Variable"', 'system-ui', '-apple-system', 'sans-serif'] },
      colors: {
        fond: c('fond'),
        carte: c('carte'),
        texte: c('texte'),
        doux: c('doux'),
        bord: c('bord'),
        accent: c('accent'),
        pos: c('pos'),
        neg: c('neg'),
        alerte: c('alerte'),
        champ: c('champ'),
      },
      borderRadius: { xl2: '1.1rem' },
    },
  },
  plugins: [],
};
