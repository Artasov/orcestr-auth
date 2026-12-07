import assert from "node:assert/strict";
import test from "node:test";

import {
  AuthClient,
  AuthSessionManager,
  authPathWithNext,
  buildOAuthAuthorizeUrl,
  consumeOAuthCodeVerifier,
  consumeOAuthState,
  isOAuthProvider,
  safeRedirectPath,
} from "../packages/core/dist/index.js";
import { ApiError } from "@orcestr/core";

const routes = {
  login: "/login",
  register: "/register",
  methods: "/methods",
  me: "/me",
  refresh: "/refresh",
  logout: "/logout",
  passwordResetRequest: "/reset/request",
  passwordResetConfirm: "/reset/confirm",
  emailVerificationCode: "/verify/send",
  emailConfirm: "/verify/confirm",
  oauthCallback: (provider) => `/oauth/${provider}`,
};

test("safe redirect accepts internal targets and rejects external redirects", () => {
  assert.equal(
    safeRedirectPath("/dashboard/overview?tab=1"),
    "/dashboard/overview?tab=1",
  );
  assert.equal(safeRedirectPath("https://evil.test", "/overview"), "/overview");
  assert.equal(safeRedirectPath("//evil.test", "/overview"), "/overview");
  assert.equal(safeRedirectPath("/%5cevil.test", "/overview"), "/overview");
  assert.equal(safeRedirectPath("/%2f%2fevil.test", "/overview"), "/overview");
  assert.equal(
    safeRedirectPath("/login?next=/admin", "/overview"),
    "/overview",
  );
});

test("auth paths preserve a safe next target", () => {
  assert.equal(
    authPathWithNext("/login", "/dashboard/overview"),
    "/login?next=%2Fdashboard%2Foverview",
  );
});

test("the bundled oauth provider set is GitHub, Google and Yandex", () => {
  assert.equal(isOAuthProvider("github"), true);
  assert.equal(isOAuthProvider("google"), true);
  assert.equal(isOAuthProvider("yandex"), true);
  assert.equal(isOAuthProvider("vk"), false);
});

test("a stale callback cannot consume the current OAuth attempt", async (t) => {
  const values = new Map();
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    location: { origin: "https://app.test" },
    sessionStorage: {
      setItem: (key, value) => values.set(key, value),
      getItem: (key) => values.get(key) ?? null,
      removeItem: (key) => values.delete(key),
    },
  } });
  t.after(() => { delete globalThis.window; });
  const target = "/invite?token=sample";
  const url = new URL(await buildOAuthAuthorizeUrl({
    provider: "google",
    clientId: "test",
    next: target,
    locale: "ru",
  }));
  assert.equal(url.searchParams.get("redirect_uri"), "https://app.test/auth/oauth/google/callback");
  const state = url.searchParams.get("state");
  assert.ok(state);
  assert.equal(consumeOAuthState("google", "previous-attempt"), null);
  const attempt = consumeOAuthState("google", state);
  assert.equal(attempt.returnTo, target);
  assert.equal(attempt.locale, "ru");
  assert.ok(consumeOAuthCodeVerifier("google"));
  assert.equal(consumeOAuthState("google", state), null);
});

test("authenticated requests refresh once and retry after an expired access cookie", async () => {
  const calls = [];
  const responses = [
    new Response(JSON.stringify({ detail: "expired" }), { status: 401 }),
    new Response(null, { status: 204 }),
    new Response(JSON.stringify({ id: 1, username: "user" }), { status: 200 }),
  ];
  const client = new AuthClient({
    routes,
    fetch: async (url, init) => {
      calls.push([url, init?.method]);
      return responses.shift();
    },
  });
  assert.equal((await client.me()).username, "user");
  assert.deepEqual(calls, [
    ["/me", "GET"],
    ["/refresh", "POST"],
    ["/me", "GET"],
  ]);
});

test("parallel unauthorized requests share one in-flight refresh", async () => {
  let refreshCalls = 0;
  let authenticated = false;
  const session = new AuthSessionManager({
    execute: async () =>
      authenticated
        ? new Response(null, { status: 204 })
        : new Response(null, { status: 401 }),
    refresh: async () => {
      refreshCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      authenticated = true;
      return new Response(null, { status: 204 });
    },
  });

  const results = await Promise.all([
    session.request("/first"),
    session.request("/second"),
  ]);
  assert.equal(refreshCalls, 1);
  assert.deepEqual(
    results.map(({ response }) => response.status),
    [204, 204],
  );
});

test("public login errors and forbidden responses never trigger refresh", async () => {
  let refreshCalls = 0;
  const session = new AuthSessionManager({
    execute: async () => new Response(null, { status: 403 }),
    refresh: async () => {
      refreshCalls += 1;
      return new Response(null, { status: 204 });
    },
  });
  const forbidden = await session.request("/forbidden");
  assert.equal(forbidden.response.status, 403);
  assert.equal(refreshCalls, 0);

  const calls = [];
  const client = new AuthClient({
    routes,
    fetch: async (url) => {
      calls.push(url);
      return new Response(
        JSON.stringify({
          error: {
            code: "invalid_credentials",
            message: "Invalid username or password.",
          },
        }),
        { status: 401 },
      );
    },
  });
  await assert.rejects(client.login("user", "wrong"));
  assert.deepEqual(calls, ["/login"]);
});

test("login includes action metadata without allowing it to replace credentials", async () => {
  let body;
  const client = new AuthClient({
    routes,
    fetch: async (_url, init) => {
      body = JSON.parse(init.body);
      return new Response(
        JSON.stringify({ user: { id: 1, username: "real-user" } }),
        { status: 200 },
      );
    },
  });

  await client.login("real-user", "real-password", {
    username: "forged-user",
    accepted_legal_documents: [{ document_slug: "terms", version: "2" }],
  });

  assert.deepEqual(body, {
    username: "real-user",
    password: "real-password",
    accepted_legal_documents: [{ document_slug: "terms", version: "2" }],
  });
});

test("failed refresh is reported without retrying the protected request", async () => {
  let requestCalls = 0;
  let refreshCalls = 0;
  const session = new AuthSessionManager({
    execute: async () => {
      requestCalls += 1;
      return new Response(null, { status: 401 });
    },
    refresh: async () => {
      refreshCalls += 1;
      return new Response(null, { status: 401 });
    },
  });
  const result = await session.request("/protected");
  assert.equal(result.response.status, 401);
  assert.equal(result.refreshFailed, true);
  assert.equal(requestCalls, 1);
  assert.equal(refreshCalls, 1);
});

test("SDK and application API share one refresh, including a delayed old 401", async () => {
  let refreshCalls = 0;
  let authenticated = false;
  let releaseSlow;
  const slow = new Promise(resolve => { releaseSlow = resolve; });
  const session = new AuthSessionManager({
    execute: async input => {
      const expired = !authenticated;
      if (input === "/slow" && expired) await slow;
      return Response.json({id: 1, username: "user"}, {status: expired ? 401 : 200});
    },
    refresh: async () => {
      refreshCalls++;
      await new Promise(resolve => setTimeout(resolve, 5));
      authenticated = true;
      return new Response(null, {status: 204});
    },
  });
  const client = new AuthClient({routes, session, fetch: () => {throw new Error("Unexpected independent transport");}});
  const delayed = session.request("/slow");
  const [user, tenant] = await Promise.all([client.me(), session.request("/tenants")]);
  releaseSlow();
  assert.equal(user.id, 1);
  assert.equal(tenant.response.status, 200);
  assert.equal((await delayed).response.status, 200);
  assert.equal(refreshCalls, 1);
});

test("refresh outages retain their server status and do not expire the session", async () => {
  const session = new AuthSessionManager({
    execute: async () => new Response(null, {status: 401}),
    refresh: async () => Response.json({error: {code: "unavailable", message: "Unavailable"}}, {status: 503}),
  });
  const results = await Promise.all([session.request("/me"), session.request("/tenant")]);
  for (const result of results) {
    assert.equal(result.refreshFailed, false);
    assert.equal(result.response.status, 503);
    assert.equal((await result.response.json()).error.code, "unavailable");
  }
});

test("a refresh network failure propagates instead of reporting an expired login", async () => {
  const offline = new TypeError("Network unavailable");
  const session = new AuthSessionManager({
    execute: async () => new Response(null, {status: 401}),
    refresh: async () => {throw offline;},
  });
  await assert.rejects(session.request("/me"), error => error === offline);
});

test("a retried request still returning 401 expires the session", async () => {
  const session = new AuthSessionManager({
    execute: async () => new Response(null, {status: 401}),
    refresh: async () => new Response(null, {status: 204}),
  });
  assert.equal((await session.request("/me")).refreshFailed, true);
});

test("structured API errors preserve their code and human-readable message", async () => {
  const client = new AuthClient({
    routes,
    fetch: async () =>
      new Response(
        JSON.stringify({
          error: {
            code: "authentication_required",
            message: "Authentication required",
          },
        }),
        { status: 401 },
      ),
  });

  await assert.rejects(client.login("user", "secret"), (error) => {
    assert.equal(error instanceof ApiError, true);
    assert.equal(error.code, "authentication_required");
    assert.equal(error.message, "Authentication required");
    return true;
  });
});

test("auth logging records request metadata without credentials or response bodies", async () => {
  const entries = [];
  const output = {
    log: (...args) => entries.push(args),
    error: () => {},
    warn: () => {},
    groupCollapsed: (...args) => entries.push(args),
    groupEnd: () => {},
  };
  const user = { id: 1, username: "test-private-user" };
  const client = new AuthClient({
    routes: { ...routes, login: `${routes.login}?token=test-query-token` },
    logging: { console: output, logRequestsTime: false, logRequestsDelay: true },
    fetch: async (url, init) => {
      if (url === routes.passwordResetRequest) {
        throw new Error("test-network-error-details");
      }
      const payload = JSON.parse(init.body);
      if (url === routes.oauthCallback("google")) {
        assert.equal(payload.code, "test-oauth-code");
        assert.equal(payload.code_verifier, "test-code-verifier");
        return Response.json({
          error: {
            code: "oauth_provider_unavailable",
            message: "test-error-response-details",
          },
        }, { status: 503 });
      }
      if (url === routes.emailConfirm) {
        assert.equal(payload.code, "test-email-code");
        return Response.json(user);
      }
      assert.deepEqual(payload, {
        username: user.username,
        password: "test-password",
        invitation_token: "test-invitation-token",
      });
      return Response.json({ user });
    },
  });

  assert.deepEqual(await client.login(user.username, "test-password", {
    invitation_token: "test-invitation-token",
  }), { user });
  await assert.rejects(client.oauthCallback("google", {
    code: "test-oauth-code",
    code_verifier: "test-code-verifier",
  }));
  assert.deepEqual(await client.confirmEmail("test-email-code"), user);
  await assert.rejects(client.requestPasswordReset("test-address@example.invalid"));

  assert.equal(entries.length, 8);
  assert.match(entries[0][0], /AUTH →.*POST.*\/login/);
  assert.match(entries[1][0], /AUTH ←.*\[200\].*ms/);
  assert.match(entries[3][0], /AUTH ✕.*\[503\].*ms/);
  assert.match(entries[5][0], /AUTH ←.*\/verify\/confirm.*\[200\]/);
  assert.match(entries[7][0], /AUTH ✕.*\[NETWORK ERROR\]/);
  assert.doesNotMatch(JSON.stringify(entries), /test-|Request data:|Response data:|Error:/);
});
