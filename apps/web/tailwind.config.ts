import forms from '@tailwindcss/forms';
import type { Config } from 'tailwindcss';

// Los tokens completos del sistema de diseño (SRS 7.1) se configuran en T054.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        fondo: '#F8FAFC',
        primario: '#0071BB',
      },
    },
  },
  plugins: [forms],
} satisfies Config;
