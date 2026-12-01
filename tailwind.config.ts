import type { Config } from 'tailwindcss';

const v = (name: string) => `var(--${name})`;
const status = (n: string) => ({ DEFAULT: v(n), soft: v(`${n}-soft`), border: v(`${n}-border`), indicator: v(`${n}-indicator`) });

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Canonical semantic tokens (docs/DESIGN_SYSTEM.md)
        background: { DEFAULT: v('background'), secondary: v('background-secondary') },
        surface: { DEFAULT: v('surface'), hover: v('surface-hover'), active: v('surface-active') },
        foreground: { DEFAULT: v('foreground'), secondary: v('foreground-secondary'), tertiary: v('foreground-tertiary') },
        border: { DEFAULT: v('border'), hover: v('border-hover'), strong: v('border-strong'), kpi: v('border-kpi') },
        primary: { DEFAULT: v('primary'), foreground: v('primary-foreground') },
        focus: v('focus'),
        success: status('success'),
        warning: status('warning'),
        danger: status('danger'),
        info: status('info'),
        neutral: status('neutral'),
        // Legacy aliases, kept so existing screens keep working
        canvas: v('canvas'),
        line: v('line'),
        ink: { DEFAULT: v('ink'), 2: v('ink-2') },
        accent: { DEFAULT: v('accent'), soft: v('accent-soft') },
        ok: { DEFAULT: v('ok'), soft: v('ok-soft') },
        risk: { DEFAULT: v('risk'), soft: v('risk-soft') },
        late: { DEFAULT: v('late'), soft: v('late-soft') },
        wait: { DEFAULT: v('wait'), soft: v('wait-soft') },
        hold: { DEFAULT: v('hold'), soft: v('hold-soft') },
      },
      fontFamily: {
        sans: [v('font-sans')],
        mono: [v('font-mono')],
      },
      // The type scale. Nothing smaller than 12px.
      fontSize: {
        title: ['24px', { lineHeight: '32px', fontWeight: '600', letterSpacing: '-0.02em' }], // page title
        section: ['16px', { lineHeight: '24px', fontWeight: '600' }], // section heading
        panel: ['14px', { lineHeight: '20px', fontWeight: '600' }], // panel heading
        body: ['14px', '20px'],
        table: ['13px', '20px'],
        meta: ['12px', '16px'], // secondary metadata
        kpi: ['28px', { lineHeight: '36px', fontWeight: '600', letterSpacing: '-0.02em' }],
      },
      borderRadius: { card: v('r-card'), input: v('r-input') },
      maxWidth: { content: '1680px' },
      boxShadow: { popover: v('shadow-popover') },
      transitionDuration: { DEFAULT: '150ms' },
    },
  },
  plugins: [],
} satisfies Config;
