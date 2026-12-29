import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parserOptions: { projectService: true },
    },
    rules: {
      "@typescript-eslint/await-thenable": "error",
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-unused-vars": "error",
      "@typescript-eslint/require-await": "error",
      "@typescript-eslint/no-misused-promises": ["error", {checksVoidReturn: false}],
    },
  },
  {
    // Exported functions in "use server" modules must be async
    files: ["api/**/*.ts"],
    rules: { "@typescript-eslint/require-await": "off" },
  },
  {
    ignores: [".next/**", "playwright-report/**", "test-results/**", "next-env.d.ts"],
  },
];

export default eslintConfig;
