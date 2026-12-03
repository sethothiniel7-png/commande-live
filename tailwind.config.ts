import type { Config } from 'tailwindcss';
import tailwindcssAnimate from 'tailwindcss-animate';

const config: Config = {
  darkMode: ['class'],
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      backgroundImage: {
        'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
        'gradient-conic':
          'conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))',
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      colors: {
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        chart: {
          '1': 'hsl(var(--chart-1))',
          '2': 'hsl(var(--chart-2))',
          '3': 'hsl(var(--chart-3))',
          '4': 'hsl(var(--chart-4))',
          '5': 'hsl(var(--chart-5))',
        },
        // Couleurs de la maquette LiveShop (prefixe ls-).
        ls: {
          bg: '#F6F4F1',
          ink: '#17141C',
          night: '#2A2530',
          muted: '#6B6573',
          soft: '#4A4452',
          line: '#ECE7E1',
          field: '#E2DCE5',
          chip: '#EAE6E0',
          coral: '#D61F45',
          'coral-dark': '#B0173A',
          'coral-soft': '#FFF7F8',
          green: '#0B7A50',
          'green-bg': '#E3F4EC',
          'green-fg': '#0B5C3D',
          orange: '#9A4A00',
          'orange-bg': '#FFF0E0',
          'orange-fg': '#7A3B00',
          blue: '#1E50C8',
          'blue-bg': '#E6EEFF',
          violet: '#6A2FC0',
          'violet-bg': '#F0E8FF',
        },
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'var(--font-sans)', 'sans-serif'],
      },
      keyframes: {
        'ls-up': {
          from: { transform: 'translateY(40px)', opacity: '0' },
          to: { transform: 'translateY(0)', opacity: '1' },
        },
        'ls-drop': {
          from: { transform: 'translateY(-16px)', opacity: '0' },
          to: { transform: 'translateY(0)', opacity: '1' },
        },
        'ls-pulse': {
          '0%': { boxShadow: '0 0 0 0 rgba(214,31,69,.6)' },
          '70%': { boxShadow: '0 0 0 8px rgba(214,31,69,0)' },
          '100%': { boxShadow: '0 0 0 0 rgba(214,31,69,0)' },
        },
        'accordion-down': {
          from: {
            height: '0',
          },
          to: {
            height: 'var(--radix-accordion-content-height)',
          },
        },
        'accordion-up': {
          from: {
            height: 'var(--radix-accordion-content-height)',
          },
          to: {
            height: '0',
          },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
        'ls-up': 'ls-up 0.25s ease-out',
        'ls-drop': 'ls-drop 0.25s ease-out',
        'ls-pulse': 'ls-pulse 1.6s infinite',
      },
    },
  },
  plugins: [tailwindcssAnimate],
};
export default config;
