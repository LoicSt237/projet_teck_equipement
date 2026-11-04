import js from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";

// D1 : un module n'importe d'un autre module que son index.ts.
const modules = [
  "auth", "users", "organization", "equipment", "assignments",
  "inventories", "dashboard", "audit", "public-sheet", "import-export",
];

const boundaryOverrides = modules.map((current) => ({
  files: [`src/modules/${current}/**/*.ts`],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: modules
          .filter((other) => other !== current)
          .map((other) => ({
            group: [
              `../${other}/*`,
              `!../${other}/index`,
              `!../${other}/index.js`,
              `**/modules/${other}/*`,
              `!**/modules/${other}/index`,
              `!**/modules/${other}/index.js`,
            ],
            message: `Module "${current}" : importer "${other}" uniquement via son index.ts (règle D1).`,
          })),
      },
    ],
  },
}));

export default tseslint.config(
  { ignores: [".claude/**", ".impeccable/**", "openspec/**", "frontend/**", "dist/**", "node_modules/**", "coverage/**", "tests/postman/**/*.json"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true }],
    },
  },
  {
    // Scripts Node (CommonJS) : outils de test et de génération, hors code applicatif.
    files: ["scripts/**/*.cjs", "tests/postman/**/*.cjs"],
    languageOptions: { sourceType: "commonjs", globals: { ...globals.node } },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  ...boundaryOverrides,
);
