import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import boundaries from "eslint-plugin-boundaries";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,

  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),

  {
    plugins: {
      boundaries,
    },
    settings: {
      "boundaries/include": ["frontend/**/*", "src/**/*"],

      "boundaries/elements": [
        {
          mode: "full",
          type: "app",
          capture: ["_", "fileName"],
          pattern: ["frontend/app/**/*"],
        },
        {
          mode: "full",
          type: "feature",
          capture: ["featureName"],
          pattern: ["frontend/features/*/**/*"],
        },
        {
          mode: "full",
          type: "shared",
          pattern: ["frontend/shared/**/*", "frontend/components/**/*"],
        },
        {
          mode: "full",
          type: "neverImport",
          pattern: ["frontend/task/**/*"],
        },
      ],
    },
    rules: {
      "boundaries/no-unknown": ["error"],
      "boundaries/no-unknown-files": ["error"],
      "boundaries/element-types": [
        "error",
        {
          default: "disallow",
          rules: [
            {
              from: ["shared"],
              allow: ["shared"],
            },
            {
              from: ["feature"],
              allow: [
                "shared",
                ["feature", { "featureName": "${from.featureName}" }],
              ],
            },
            {
              from: ["app"],
              allow: [
                "shared",
                "feature",
                ["app", { "fileName": "*.css" }],
              ],
            },
            {
              from: ["neverImport"],
              allow: ["shared", "feature"], 
            },
          ],
        },
      ],
    },
  },
]);

export default eslintConfig;