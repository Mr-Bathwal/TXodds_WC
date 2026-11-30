// FILE: eslint.config.mjs - ESLint 'flat config' that extends Next.js's recommended rules (core-
// web-vitals + TypeScript).
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// defineConfig builds the config array; spread the two Next presets, then add ignores.
const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  // globalIgnores: folders ESLint must skip (build output and generated type files).
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
