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
    // deploy.sh builds into .next.new beside the live .next, keeps the previous build as .next.old until the health
    // check passes and a rolled-back build as .next.failed.
    ".next.new/**",
    ".next.old/**",
    ".next.failed/**",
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
        // round 22 (owner's design rules): the viewport height jumps on phones as the browser bar shows and hides
        {
          selector: "Literal[value=/(^|\\s)(min-h-screen|h-screen|max-h-screen)(\\s|$)|\\[[^\\]]*\\d+vh\\]/]",
          message: "Use svh / dvh (min-h-svh, h-[60svh]), not vh or *-screen: the page jumps on phones.",
        },
        {
          selector: "TemplateElement[value.raw=/(^|\\s)(min-h-screen|h-screen|max-h-screen)(\\s|$)|\\[[^\\]]*\\d+vh\\]/]",
          message: "Use svh / dvh (min-h-svh, h-[60svh]), not vh or *-screen: the page jumps on phones.",
        },
        // round 22: Tailwind's cool greys are off-hue; slate is re-tinted to the brand teal in globals.css
        {
          selector: "Literal[value=/(^|[\\s:])(text|bg|border|ring|from|to|via|fill|stroke|divide|outline)-(gray|zinc|neutral|stone)-\\d/]",
          message: "Use slate (re-tinted to the brand hue) or a brand token, not gray / zinc / neutral / stone.",
        },
      ],
    },
  },
]);

export default eslintConfig;
