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
    "eslint.config.mjs",
    "next.config.ts",
    "postcss.config.mjs",
  ]),

  {
    plugins: {
      boundaries,
    },
    settings: {
      "boundaries/elements": [
        {
          type: "app",
          pattern: "app",
        },
        {
          type: "feature",
          pattern: "features/*",
          capture: ["featureName"],
        },
        {
          type: "shared",
          pattern: "shared",
        },
        {
          // Legacy connection helpers kept from the original scaffold.
          type: "shared",
          pattern: "components",
          partialMatch: false,
        },
      ],
    },
    rules: {
      "boundaries/no-unknown-dependencies": ["error"],
      // Data-loading and form-reset effects intentionally synchronize local
      // state with props, storage and API responses.
      "react-hooks/set-state-in-effect": "off",
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          policies: [
            {
              from: { element: { type: "shared" } },
              allow: [{ to: { element: { type: "shared" } } }],
            },
            {
              from: { element: { type: "feature" } },
              allow: [
                { to: { element: { type: "shared" } } },
                {
                  to: {
                    element: {
                      type: "feature",
                      captured: {
                        featureName: "{{from.featureName}}",
                      },
                    },
                  },
                },
              ],
            },
            {
              from: { element: { type: "app" } },
              allow: [
                { to: { element: { types: ["shared", "feature"] } } },
              ],
            },
          ],
        },
      ],
    },
  },
]);

export default eslintConfig;
