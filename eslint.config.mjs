import {
  defineConfig,
  globalIgnores,
} from "eslint/config";

import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypeScript from "eslint-config-next/typescript";

export default defineConfig([
  ...nextCoreWebVitals,
  ...nextTypeScript,

  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",

    /*
     * MapLibreからコピーした外部生成物。
     * プロジェクト側で保守するソースコードではないため、
     * ESLintの検査対象から除外する。
     */
    "public/maplibre-gl-worker.mjs",
  ]),
]);