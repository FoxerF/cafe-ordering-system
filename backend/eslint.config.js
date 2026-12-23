import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
    {
        ignores: [
            "dist/**",
            "generated/**",
            "coverage/**",
            "node_modules/**"
        ]
    },

    js.configs.recommended,
    ...tseslint.configs.recommended,

    {
        files: [
            "src/**/*.ts",
            "prisma/**/*.ts",
            "prisma7.config.ts"
        ],
        languageOptions: {
            globals: globals.node
        },
        rules: {
            "@typescript-eslint/no-unused-vars": [
                "error",
                { argsIgnorePattern: "^_" }
            ]
        }
    }
);