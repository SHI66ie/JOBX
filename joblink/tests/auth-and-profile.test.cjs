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
  const customRequire = (id) => {
    if (id.startsWith("@/")) {
      return load(path.join("src", `${id.slice(2)}.ts`));
    }
    return require(id);
  };
  new Function("require", "module", "exports", code)(customRequire, result, result.exports);
  return result.exports;
}

const { clearAuthJsCookies } = load("src/utils/auth-cookies.ts");
const { candidateProfileFromRowAndMeta, mergeSkills } = load("src/lib/profile.ts");
const {
  isMissingColumnError,
  publicErrorMessage,
  loadCandidateProfile,
  persistCandidateProfile,
} = load("src/lib/public-user.ts");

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

test("isMissingColumnError and publicErrorMessage classify Supabase errors accurately", () => {
  assert.equal(isMissingColumnError({ code: "42703", message: "column users.cv_data does not exist" }), true);
  assert.equal(isMissingColumnError({ code: "PGRST204", message: "Could not find column" }), true);
  assert.equal(isMissingColumnError({ code: "42501", message: "permission denied" }), false);

  assert.match(
    publicErrorMessage({ code: "42501", message: "new row violates row-level security" }, "fallback", "profile"),
    /RLS policies on users/,
  );
  assert.match(
    publicErrorMessage({ code: "42501", message: "new row violates row-level security" }, "fallback", "company"),
    /RLS policies on companies/,
  );
});

test("loadCandidateProfile retries basic columns when optional columns are missing", async () => {
  const selects = [];
  const supabase = {
    from() {
      return {
        select(cols) {
          selects.push(cols);
          return {
            eq() {
              return {
                async maybeSingle() {
                  if (cols.includes("cv_data") || cols.includes("title")) {
                    return { data: null, error: { code: "42703", message: "column users.title does not exist" } };
                  }
                  return { data: { first_name: "Ada", last_name: "Obi", bio: "DB bio" }, error: null };
                },
              };
            },
          };
        },
      };
    },
  };

  const profile = await loadCandidateProfile(supabase, {
    id: "user-1",
    user_metadata: { title: "Designer" },
  });

  assert.equal(selects.length, 2);
  assert.equal(profile.firstName, "Ada");
  assert.equal(profile.bio, "DB bio");
  assert.equal(profile.title, "Designer");
});

test("persistCandidateProfile returns DB errors instead of re-bloating JWT, but falls back on missing columns", async () => {
  let authUpdateCalls = 0;
  const rlsSupabase = {
    from() {
      return {
        update() {
          return {
            eq() {
              return {
                select() {
                  return {
                    async maybeSingle() {
                      return { data: null, error: { code: "42501", message: "row-level security policy violation" } };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
    auth: {
      async updateUser() {
        authUpdateCalls += 1;
        return { error: null };
      },
    },
  };

  const rlsResult = await persistCandidateProfile(
    rlsSupabase,
    { id: "user-1", user_metadata: {} },
    { bio: "Hello" },
  );
  assert.match(rlsResult.error || "", /RLS policies on users/);
  assert.equal(authUpdateCalls, 0);

  let updatedMeta = null;
  const unmigratedSupabase = {
    from() {
      return {
        update() {
          return {
            eq() {
              return {
                select() {
                  return {
                    async maybeSingle() {
                      return { data: null, error: { code: "42703", message: "column users.title does not exist" } };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
    auth: {
      async updateUser({ data }) {
        updatedMeta = data;
        return { error: null };
      },
    },
  };

  const fallbackResult = await persistCandidateProfile(
    unmigratedSupabase,
    { id: "user-1", user_metadata: {} },
    { title: "Engineer", bio: "Hello" },
  );
  assert.deepEqual(fallbackResult, {});
  assert.deepEqual(updatedMeta, { title: "Engineer", bio: "Hello" });
});

test("mergeSkills deduplicates skill names across different capitalization", () => {
  assert.deepEqual(
    mergeSkills(["React", "TypeScript"], ["react", "Next.js", "TYPESCRIPT", "  next.js  "]),
    ["React", "TypeScript", "Next.js"],
  );
  const profile = candidateProfileFromRowAndMeta(
    { skills: ["React", "react", "Node.js", "node.js"] },
    {},
  );
  assert.deepEqual(profile.skills, ["React", "Node.js"]);
});
