/* eslint-disable @typescript-eslint/no-require-imports -- Node test harness loads TypeScript utilities without a separate test framework. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(relPath) {
  const source = fs.readFileSync(path.join(__dirname, "..", relPath), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const result = { exports: {} };
  new Function("require", "module", "exports", code)(require, result, result.exports);
  return result.exports;
}

const { extractJsonText, askAIJson } = load("src/lib/ai.ts");

test("extractJsonText strips code fences and extracts embedded JSON objects", () => {
  assert.equal(extractJsonText('```json\n{"ok":true}\n```'), '{"ok":true}');
  assert.equal(
    extractJsonText('Here is the JSON result:\n{"score":88,"grade":"Strong Fit"}\nThanks!'),
    '{"score":88,"grade":"Strong Fit"}',
  );
  assert.throws(() => extractJsonText("not json at all"), /invalid JSON/i);
});

test("askAIJson rejects instead of returning fake data when no AI provider key is set", async () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevOpenAI = process.env.OPENAI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;

  try {
    await assert.rejects(
      () =>
        askAIJson({
          userPrompt: "Test prompt",
        }),
      /not configured/i,
    );
  } finally {
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    if (prevOpenAI !== undefined) process.env.OPENAI_API_KEY = prevOpenAI;
  }
});
