// FILE: postcss.config.mjs - PostCSS pipeline config: enables the Tailwind CSS v4 PostCSS plugin so
// Tailwind classes are compiled into CSS at build time.
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;
