/* eslint-disable @typescript-eslint/no-require-imports -- Node test harness loads TypeScript modules without a separate test framework. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(relPath, overrides = {}) {
  const source = fs.readFileSync(path.join(__dirname, "..", relPath), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const result = { exports: {} };
  const customRequire = (id) => {
    if (overrides[id]) return overrides[id];
    if (id.startsWith("@/")) {
      return load(path.join("src", `${id.slice(2)}.ts`), overrides);
    }
    return require(id);
  };
  new Function("require", "module", "exports", code)(customRequire, result, result.exports);
  return result.exports;
}

function makeActionHarness() {
  const state = { user: null, updates: [] };

  const actions = load("src/app/login/actions.ts", {
    "next/cache": { revalidatePath() {} },
    "next/navigation": {
      redirect(url) {
        const err = new Error("NEXT_REDIRECT");
        err.url = url;
        throw err;
      },
    },
    "next/headers": { async headers() { return new Headers(); } },
    "@/utils/supabase/server": {
      async createClient() {
        return {
          auth: {
            async getUser() {
              return { data: { user: state.user } };
            },
            async updateUser(payload) {
              state.updates.push(payload.data);
              return { error: null };
            },
          },
        };
      },
    },
    "@/lib/admin-events": { async logActivity() {} },
    "@/lib/app-settings": { async isSignupEnabled() { return true; } },
  });

  async function addRole(metadata, role) {
    state.user = { id: "user-1", email: "user@example.com", user_metadata: metadata };
    state.updates = [];
    const form = new FormData();
    form.set("role", role);
    let redirectUrl = null;
    try {
      await actions.addRole(form);
    } catch (err) {
      if (err && err.message === "NEXT_REDIRECT") redirectUrl = err.url;
      else throw err;
    }
    return { redirectUrl, updates: state.updates };
  }

  return { addRole };
}

const { getStoredRoles } = load("src/utils/auth.ts");

test("getStoredRoles reads stored roles without the legacy candidate default", () => {
  assert.deepEqual(getStoredRoles({ user_metadata: { roles: ["candidate", "employer"] } }), ["candidate", "employer"]);
  assert.deepEqual(getStoredRoles({ user_metadata: { role: "employer" } }), ["employer"]);
  assert.deepEqual(getStoredRoles({ user_metadata: {} }), []);
  assert.deepEqual(getStoredRoles(null), []);
});

test("new candidate account cannot add the employer role", async () => {
  const { addRole } = makeActionHarness();
  const result = await addRole(
    { roles: ["candidate"], role: "candidate", candidate_onboarded: true, employer_onboarded: false },
    "employer",
  );

  assert.equal(result.redirectUrl, "/dashboard/settings?tab=account");
  assert.equal(result.updates.length, 0);
});

test("new employer account cannot add the job seeker role", async () => {
  const { addRole } = makeActionHarness();
  const result = await addRole(
    { roles: ["employer"], role: "employer", employer_onboarded: true, candidate_onboarded: false },
    "candidate",
  );

  assert.equal(result.redirectUrl, "/employer/settings?tab=account");
  assert.equal(result.updates.length, 0);
});

test("old dual-role account still opens both dashboards", async () => {
  const { addRole } = makeActionHarness();
  const metadata = {
    roles: ["candidate", "employer"],
    role: "candidate",
    candidate_onboarded: true,
    employer_onboarded: true,
  };

  const toEmployer = await addRole(metadata, "employer");
  assert.equal(toEmployer.redirectUrl, "/employer/dashboard");
  assert.equal(toEmployer.updates.length, 0);

  const toCandidate = await addRole(metadata, "candidate");
  assert.equal(toCandidate.redirectUrl, "/dashboard");
  assert.equal(toCandidate.updates.length, 0);
});

test("old dual-role account can still finish onboarding for its stored role", async () => {
  const { addRole } = makeActionHarness();
  const result = await addRole(
    {
      roles: ["candidate", "employer"],
      role: "candidate",
      candidate_onboarded: true,
      employer_onboarded: false,
    },
    "employer",
  );

  assert.equal(result.redirectUrl, "/onboarding?role=employer");
  assert.equal(result.updates.length, 1);
  assert.deepEqual(result.updates[0].roles, ["candidate", "employer"]);
  assert.equal(result.updates[0].role, "employer");
  assert.equal(result.updates[0].employer_onboarded, false);
});
