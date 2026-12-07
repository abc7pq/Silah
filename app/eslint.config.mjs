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
    // deploy.sh builds into .next.new beside the live .next, then swaps it in.
    ".next.new/**",
  ]),
  {
    // Tailwind splits class names on whitespace, so `shadow-[0_4px_rgba(14, 59, 67,.2)]` silently becomes three
    // broken classes and the shadow disappears. Brand v2's colour swap did this to 13 classes; keep it from coming back.
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "Literal[value=/\\[[^\\]\\s]*\\(\\d+,\\s/]",
          message: "Space inside a Tailwind arbitrary value (e.g. rgba(14, 59, …)): write rgba(14,59,67,.2) with no spaces.",
        },
        {
          selector: "TemplateElement[value.raw=/\\[[^\\]\\s]*\\(\\d+,\\s/]",
          message: "Space inside a Tailwind arbitrary value (e.g. rgba(14, 59, …)): write rgba(14,59,67,.2) with no spaces.",
        },
      ],
    },
  },
]);

export default eslintConfig;
