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

const { clearAuthJsCookies } = load("src/utils/auth-cookies.ts");
const { candidateProfileFromRowAndMeta } = load("src/lib/profile.ts");

test("clearAuthJsCookies deletes all authjs cookies with matching secure flag and leaves Supabase cookies", () => {
  const deleted = [];
  const source = [
    { name: "__Secure-authjs.session-token.0" },
    { name: "__Host-authjs.csrf-token" },
    { name: "authjs.callback-url" },
    { name: "sb-proj-auth-token.0" },
  ];

  clearAuthJsCookies(source, {
    delete: (opts) => deleted.push(opts),
  });

  assert.deepEqual(deleted, [
    { name: "__Secure-authjs.session-token.0", path: "/", secure: true },
    { name: "__Host-authjs.csrf-token", path: "/", secure: true },
    { name: "authjs.callback-url", path: "/", secure: false },
  ]);
});

test("candidateProfileFromRowAndMeta prefers users row and falls back to legacy metadata", () => {
  const migrated = candidateProfileFromRowAndMeta(
    {
      first_name: "Ada",
      last_name: "Obi",
      title: "Frontend Engineer",
      bio: "Builds fast web apps.",
      skills: ["React", "TypeScript"],
      resume_url: "user-1/cv.pdf",
    },
    {
      first_name: "Old",
      bio: "Stale bio",
      skills: ["jQuery"],
    },
  );

  assert.deepEqual(migrated, {
    firstName: "Ada",
    lastName: "Obi",
    title: "Frontend Engineer",
    bio: "Builds fast web apps.",
    skills: ["React", "TypeScript"],
    resumeUrl: "user-1/cv.pdf",
  });

  const legacy = candidateProfileFromRowAndMeta(
    { first_name: "Ada", last_name: "Obi", title: null, bio: null, skills: [], resume_url: null },
    {
      title: "Product Designer",
      bio: "Legacy bio in JWT",
      skills: "Figma, UX",
      resume_url: "user-1/legacy.pdf",
    },
  );

  assert.deepEqual(legacy, {
    firstName: "Ada",
    lastName: "Obi",
    title: "Product Designer",
    bio: "Legacy bio in JWT",
    skills: ["Figma", "UX"],
    resumeUrl: "user-1/legacy.pdf",
  });

  const cleared = candidateProfileFromRowAndMeta(
    { first_name: "Ada", last_name: "Obi", title: "", bio: "", skills: [], resume_url: "" },
    { title: null, bio: null, skills: null, resume_url: null },
  );

  assert.deepEqual(cleared, {
    firstName: "Ada",
    lastName: "Obi",
    title: "",
    bio: "",
    skills: [],
    resumeUrl: "",
  });
});
