import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Side builds (NEXT_DIST_DIR=.next-perf / .next-cust / …, see next.config.ts) are build output too.
    ".next-*/**",
    // Generated Prisma client (when it is emitted inside the project).
    "src/generated/**",
    // One-off CommonJS helper scripts (screenshots, brand assets): not app code, plain Node.
    "scripts/*.cjs",
  ]),
]);

export default eslintConfig;
