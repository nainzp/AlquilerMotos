import forms from '@tailwindcss/forms';
import type { Config } from 'tailwindcss';

// T054 · Tokens del sistema de diseño (SRS 7.1). Los colores de estado (exito, alerta, peligro) se usan
// en fondos, puntos, barras e iconos; el texto va en su tono oscuro (emerald-700, amber-700, rose-600/700).
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        fondo: '#F8FAFC',
        // Borde de los campos de formulario: contraste ≥ 3:1 sobre blanco (WCAG 1.4.11).
        campo: '#7F8EA3',
        primario: { DEFAULT: '#0071BB', hover: '#005B96', oscuro: '#0369A1' },
        cian: '#00B7D9',
        cielo: '#9FD7E5',
        exito: '#69B75E',
        alerta: { DEFAULT: '#FEC800', oro: '#A28034' },
        peligro: '#F7003C',
        especial: { DEFAULT: '#F97316', oscuro: '#EA580C' },
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      width: { sidebar: '260px' },
      minHeight: { tactil: '48px' },
    },
  },
  plugins: [forms],
} satisfies Config;
