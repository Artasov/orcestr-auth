import assert from "node:assert/strict";
import { after, afterEach, beforeEach, test } from "node:test";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><body></body>", {
  url: "https://orcestr.test",
  pretendToBeVisual: true,
});
globalThis.window = dom.window;
globalThis.document = window.document;
for (const name of [
  "Node",
  "HTMLElement",
  "Element",
  "MutationObserver",
  "HTMLInputElement",
]) {
  globalThis[name] = window[name];
}
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.requestAnimationFrame = window.requestAnimationFrame.bind(window);
globalThis.cancelAnimationFrame = window.cancelAnimationFrame.bind(window);
window.matchMedia = () => ({
  matches: false,
  addEventListener() {},
  removeEventListener() {},
});
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { act, createElement: h, useEffect } = await import("react");
const { createRoot } = await import("react-dom/client");
const { QueryClient, QueryClientProvider } =
  await import("@tanstack/react-query");
const { OrcestrUiProvider } = await import("@orcestr/ui");
const { AuthProvider } = await import("@orcestr/auth-react");
const {
  AuthI18nProvider,
  LoginForm,
  RegisterForm,
  OAuthButtons,
  VerifyEmailForm,
  ForgotPasswordForm,
  ResetPasswordForm,
  ChangePasswordForm,
} = await import("../packages/forms/dist/index.js");

const methods = {
  email_password_allowed: true,
  allowed_email_domains: [],
  allowed_oauth_providers: ["google"],
  oauth_client_ids: { google: "test-client" },
};
const doc = {
  id: "terms",
  title: "Terms",
  version: "1",
  language: "en",
  contentHash: "abc",
  href: "/terms",
  acceptance: { document_slug: "terms", version: "1" },
};
const privacy = { ...doc, id: "privacy", title: "Privacy" };
let root, client, cache;
beforeEach(() => {
  document.body.innerHTML = "<div id='root'></div>";
  root = createRoot(document.getElementById("root"));
  client = {};
  cache = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: Infinity },
    },
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  cache.clear();
});
after(() => dom.window.close());

async function mount(element) {
  await act(async () =>
    root.render(
      h(
        QueryClientProvider,
        { client: cache },
        h(AuthProvider, { client }, h(OrcestrUiProvider, {}, element)),
      ),
    ),
  );
}
const find = (selector) => document.querySelector(selector);
const inputs = () => [...document.querySelectorAll("form input")];
async function change(el, value) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    ).set.call(el, value);
    el.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
}
async function click(el) {
  await act(async () => el.click());
}
async function settle() {
  await act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
}
async function fillLogin(name = "alpha") {
  await change(inputs()[0], name);
  await change(inputs()[1], "secret-value");
}

for (const Form of [LoginForm, RegisterForm]) {
  test(
    Form.name +
      " keeps controls labelled and provider buttons stable on keystrokes",
    async () => {
      let renders = 0,
        mounts = 0;
      function ProviderButton({ label, onClick }) {
        renders++;
        useEffect(() => {
          mounts++;
        }, []);
        return h("button", { type: "button", onClick }, label);
      }
      const props = {
        methods,
        oauthButtons: { buttonComponent: ProviderButton },
      };
      await mount(h(Form, props));
      assert.ok(inputs().every((input) => input.labels.length === 1));
      const first = inputs()[0],
        initialRenders = renders;
      for (const value of ["a", "ab", "abc"]) await change(first, value);
      assert.equal(renders, initialRenders);
      assert.equal(mounts, 1);
      assert.equal(inputs()[0], first);
      assert.equal(first.value, "abc");
    },
  );
}

test("password login challenges only the authenticated attempt and retries the same credentials", async () => {
  const calls = [];
  client.login = async (username, password, payload) => {
    calls.push([username, password, payload]);
    if (!payload.accepted_legal_documents.length)
      throw new Error("requires-consent");
    return { user: { id: username } };
  };
  let user;
  const props = {
    methods,
    legalConsent: { documents: [doc] },
    requestConsentOnError: (e) => e.message === "requires-consent",
    onSuccess: (result) => {
      user = result;
    },
  };
  await mount(h(LoginForm, props));
  assert.equal(find("button[type=submit]").disabled, true);
  await fillLogin();
  await click(find("button[type=submit]"));
  assert.equal(find("[role=dialog]")?.getAttribute("aria-modal"), "true");
  await click(find("[role=dialog] label[for]"));
  await click(find("[role=dialog] button:last-child"));
  await settle();
  assert.deepEqual(
    calls.map(([name, password, data]) => [
      name,
      password,
      data.accepted_legal_documents,
    ]),
    [
      ["alpha", "secret-value", []],
      ["alpha", "secret-value", [doc.acceptance]],
    ],
  );
  assert.deepEqual(user, { id: "alpha" });
  assert.equal(window.localStorage.length, 0);
  await mount(h(LoginForm, { ...props, key: "new-account" }));
  await fillLogin("beta");
  await click(find("button[type=submit]"));
  assert.equal(find("[role=dialog] input").checked, false);
});

test("selection and prior acceptances require the exact revision", async () => {
  let counts = 0;
  client.login = async () => {
    counts++;
    return { user: { id: "current" } };
  };
  const render = (docs) =>
    mount(
      h(LoginForm, {
        methods,
        legalConsent: { documents: docs, acceptedDocuments: [doc] },
      }),
    );
  await render([doc, privacy]);
  await fillLogin();
  await click(find("button[type=submit]"));
  const dialog = find("[role=dialog]");
  const boxes = () => [...dialog.querySelectorAll("input")];
  assert.deepEqual(
    boxes().map((el) => el.checked),
    [true, false],
  );
  await click(boxes()[1]);
  let latest = doc;
  for (const patch of [
    { version: "2" },
    { language: "ru" },
    { contentHash: "xyz" },
  ]) {
    latest = { ...latest, ...patch };
    await render([latest, privacy]);
    assert.equal(find("[role=dialog]"), dialog);
    assert.deepEqual(
      boxes().map((el) => el.checked),
      [false, true],
    );
    const label = dialog.querySelector("label[for]");
    await click(label.querySelector("a"));
    assert.equal(boxes()[0].checked, false);
    await click(label.querySelector("span.oui-text:last-child"));
    assert.equal(boxes()[0].checked, true);
  }
  await click(dialog.querySelector("button:last-child"));
  assert.equal(counts, 1);
});

test("OAuth starts once, releases after failure, and supports retry", async () => {
  let reject,
    calls = 0,
    error;
  const props = {
    providers: ["google"],
    clientIds: methods.oauth_client_ids,
    next: "/next",
    authorizeHandler: () => {
      calls++;
      return new Promise((_, fail) => {
        reject = fail;
      });
    },
    onAuthorizationError: (cause) => {
      error = cause;
    },
  };
  await mount(h(OAuthButtons, props));
  const button = find("button");
  await act(async () => {
    button.click();
    button.click();
  });
  assert.equal(calls, 1);
  assert.equal(button.disabled, true);
  await act(async () => reject(new Error("unavailable")));
  assert.equal(error.message, "unavailable");
  assert.match(find("[role=alert]").textContent, /try/i);
  assert.equal(button.disabled, false);
  await click(button);
  assert.equal(calls, 2);
  await act(async () => reject(new Error("unavailable")));
});

test("cancel releases the OAuth attempt and discards checked consent", async () => {
  let cancelled = 0,
    calls = 0;
  await mount(
    h(LoginForm, {
      methods,
      legalConsent: { documents: [doc], onCancel: () => cancelled++ },
      oauthButtons: {
        autoAuthorizeProvider: "google",
        authorizeHandler: () => {
          calls++;
        },
      },
    }),
  );
  const dialog = find("[role=dialog]");
  await click(dialog.querySelector("label[for]"));
  await click(dialog.querySelector("button"));
  assert.equal(cancelled, 1);
  assert.equal(calls, 0);
  const provider = find("form button[type=button]");
  assert.equal(provider.disabled, false);
  await click(provider);
  assert.equal(find("[role=dialog] input").checked, false);
});

test("resend clears the old verification error and identifies the address", async () => {
  client.confirmEmail = async () => {
    throw new Error("Old code invalid");
  };
  client.sendVerificationCode = async () => ({ sent: true });
  await mount(h(VerifyEmailForm, { email: "example@test.local" }));
  await change(inputs()[0], "123456");
  await click(find("button[type=submit]"));
  await settle();
  assert.match(document.body.textContent, /Old code invalid/);
  await click(find("button[type=button]"));
  await settle();
  assert.doesNotMatch(document.body.textContent, /Old code invalid/);
  assert.match(find("[role=status]").textContent, /example@test.local/);
  assert.equal(inputs()[0].value, "");
});

test("change password requires the current password and a matching confirmation", async () => {
  let sent;
  await mount(
    h(ChangePasswordForm, {
      submit: (payload) => {
        sent = payload;
      },
    }),
  );
  await change(inputs()[1], "12345678");
  assert.equal(find("button[type=submit]").disabled, true);
  await change(inputs()[0], "old-password");
  await change(inputs()[2], "12345678");
  await click(find("button[type=submit]"));
  assert.deepEqual(sent, {
    currentPassword: "old-password",
    newPassword: "12345678",
  });
});

test("reset shows the destination and supports resend and address changes", async () => {
  let sent,
    editing = false;
  client.requestPasswordReset = async (email) => {
    sent = email;
  };
  await mount(
    h(ResetPasswordForm, {
      email: "user@test.local",
      onChangeEmail: () => {
        editing = true;
      },
    }),
  );
  const actions = [...document.querySelectorAll("button[type=button]")];
  await click(actions[0]);
  await settle();
  assert.equal(sent, "user@test.local");
  assert.match(find("[role=status]").textContent, /user@test.local/);
  await click(actions[1]);
  assert.equal(editing, true);
});

test("empty policy explains unavailable sign-in and exposes retry", async () => {
  let retried = false;
  await mount(
    h(LoginForm, {
      methods: {
        ...methods,
        email_password_allowed: false,
        allowed_oauth_providers: [],
        country_known: false,
      },
      onRetryMethods: () => {
        retried = true;
      },
    }),
  );
  assert.match(document.body.textContent, /location/);
  assert.equal(inputs()[0].disabled, true);
  await click(find("button[type=button]"));
  assert.equal(retried, true);
});

for (const locale of ["en", "ru"]) {
  test(`${locale}: an undelivered verification email preserves the entered code and allows retry`, async () => {
    const deliveries = [false, true];
    client.sendVerificationCode = async () => ({ sent: deliveries.shift() });
    await mount(h(AuthI18nProvider, { locale }, h(VerifyEmailForm, { email: "user@test.local" })));
    await change(inputs()[0], "234567");
    await click(find("button[type=button]"));
    await settle();
    assert.match(find("[role=alert]").textContent, locale === "ru" ? /Не удалось отправить код/ : /Could not send the confirmation code/);
    assert.doesNotMatch(document.body.textContent, /user@test.local/);
    assert.equal(inputs()[0].value, "234567");
    assert.equal(find("button[type=button]").disabled, false);

    await click(find("button[type=button]"));
    await settle();
    assert.equal(find("[role=alert]"), null);
    assert.match(find("[role=status]").textContent, /user@test.local/);
    assert.equal(inputs()[0].value, "");
  });
}

test("password recovery freezes the sent email until a failed request can be retried", async () => {
  let rejectRequest;
  const requested = [];
  let address;
  client.requestPasswordReset = async (email) => {
    requested.push(email);
    if (requested.length === 1) {
      await new Promise((_, reject) => { rejectRequest = reject; });
    }
  };
  await mount(h(ForgotPasswordForm, { onCodeRequested: (email) => { address = email; } }));
  await change(inputs()[0], "first@test.local");
  await click(find("button[type=submit]"));
  await settle();
  assert.equal(inputs()[0].disabled, true);
  assert.equal(address, undefined);

  await act(async () => rejectRequest(new Error("Request failed")));
  await settle();
  assert.equal(inputs()[0].disabled, false);
  assert.equal(inputs()[0].value, "first@test.local");
  await change(inputs()[0], "retry@test.local");
  await click(find("button[type=submit]"));
  await settle();
  assert.deepEqual(requested, ["first@test.local", "retry@test.local"]);
  assert.equal(address, "retry@test.local");
});

test("password recovery freezes the code and password while confirmation is pending", async () => {
  let finish;
  let sent;
  let succeeded = false;
  client.confirmPasswordReset = async (payload) => {
    sent = payload;
    await new Promise((resolve) => { finish = resolve; });
  };
  await mount(h(ResetPasswordForm, { email: "user@test.local", onSuccess: () => { succeeded = true; } }));
  await change(inputs()[0], "234567");
  await change(inputs()[1], "new-test-password");
  await click(find("button[type=submit]"));
  await settle();
  assert.ok(inputs().every((input) => input.disabled));
  assert.deepEqual(sent, { email: "user@test.local", code: "234567", password: "new-test-password" });
  assert.equal(succeeded, false);

  await act(async () => finish());
  await settle();
  assert.equal(succeeded, true);
});
