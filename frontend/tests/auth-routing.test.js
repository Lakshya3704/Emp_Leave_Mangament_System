import test from "node:test";
import assert from "node:assert/strict";
import { getDashboardPath } from "../src/utils/roleRoutes.js";
import { clearSession, getAuthToken, getStoredUser, storeSession } from "../src/utils/authStorage.js";

test("each account role gets its own dashboard and unknown roles are denied", () => {
  assert.equal(getDashboardPath("admin"), "/admin/dashboard");
  assert.equal(getDashboardPath("manager"), "/manager/dashboard");
  assert.equal(getDashboardPath("employee"), "/employee/dashboard");
  assert.equal(getDashboardPath("unknown"), "/login");
});

test("auth storage writes and clears both token and cached user for logout", () => {
  const values = new Map();
  const original = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
  try {
    const user = { id: "test-user", role: "manager" };
    storeSession("session-token", user);
    assert.equal(getAuthToken(), "session-token");
    assert.deepEqual(getStoredUser(), user);
    clearSession();
    assert.equal(getAuthToken(), null);
    assert.equal(getStoredUser(), null);
  } finally {
    if (original === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = original;
  }
});

test("invalid cached user JSON is discarded", () => {
  const values = new Map([["user", "not-json"]]);
  const original = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
  try {
    assert.equal(getStoredUser(), null);
    assert.equal(values.has("user"), false);
  } finally {
    if (original === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = original;
  }
});
