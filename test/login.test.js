import test from "node:test";
import assert from "node:assert/strict";

class Element {
  constructor() {
    this.value = "";
    this.textContent = "";
    this.disabled = false;
    this.listeners = {};
    this.attributes = {};
    this.classList = { toggle() {} };
    this.valid = true;
  }
  addEventListener(type, handler) { this.listeners[type] = handler; }
  dispatch(type) { return this.listeners[type]({ preventDefault() {} }); }
  setAttribute(name, value) { this.attributes[name] = value; }
  checkValidity() { return this.valid; }
  focus() { this.focused = true; }
}

test("signup and login remain usable while initial session lookup is pending", async () => {
  const elements = new Map();
  globalThis.document = {
    documentElement: { dataset: {} },
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, new Element());
      return elements.get(selector);
    },
  };
  const local = new Map();
  const session = new Map();
  let destination;
  globalThis.window = {
    localStorage: { getItem: (key) => local.get(key) ?? null, setItem: (key, value) => local.set(key, value) },
    sessionStorage: { setItem: (key, value) => session.set(key, value), removeItem: (key) => session.delete(key) },
    location: { href: "https://example.test/STUCK/login.html", replace: (value) => { destination = value; } },
  };
  let client;
  try {
    client = await import("../src/client.js");
    client.supabase.auth.getSession = () => new Promise(() => {});
    let resetRequest;
    let resetFailure = true;
    client.supabase.auth.resetPasswordForEmail = async (value, options) => {
      resetRequest = { value, options };
      return resetFailure ? { error: new Error("E-mail indisponível") } : { error: null };
    };
    let signupCredentials;
    let failure = true;
    client.supabase.auth.signUp = async (value) => {
      signupCredentials = value;
      if (failure) return { data: null, error: new Error("Conexão indisponível") };
      return { data: { session: null }, error: null };
    };
    client.supabase.auth.signInWithPassword = async () => ({
      data: { session: { user: { id: "1" } } }, error: null,
    });
    let oauthOptions;
    const oauthFailures = new Map([["github", true], ["google", true]]);
    let pendingOAuthProvider;
    let finishOAuth;
    client.supabase.auth.signInWithOAuth = async (options) => {
      oauthOptions = options;
      if (options.provider === pendingOAuthProvider) {
        return new Promise((resolve) => {
          finishOAuth = () => resolve({
            data: { provider: options.provider, url: `https://${options.provider}.test/oauth/authorize` },
            error: null,
          });
        });
      }
      return oauthFailures.get(options.provider)
        ? { data: null, error: new Error("Provedor indisponível") }
        : { data: { provider: options.provider, url: `https://${options.provider}.test/oauth/authorize` }, error: null };
    };
    await import("../src/login.js");
    const element = (id) => elements.get(`#${id}`);
    await element("forgot-password").dispatch("click");
    assert.match(element("login-message").textContent, /Informe um endereço de e-mail válido/);
    assert.equal(element("login-email").focused, true);
    element("login-email").value = "test@example.test";
    await element("forgot-password").dispatch("click");
    assert.match(element("login-message").textContent, /E-mail indisponível/);
    assert.equal(resetRequest.value, "test@example.test");
    assert.equal(resetRequest.options.redirectTo, "https://example.test/STUCK/login.html?reset-password=1");
    resetFailure = false;
    await element("forgot-password").dispatch("click");
    assert.match(element("login-message").textContent, /Se houver uma conta com esse e-mail/);
    element("show-signup").dispatch("click");
    assert.equal(element("show-signup").attributes["aria-pressed"], "true");
    assert.equal(element("signup-name-field").hidden, false);
    assert.equal(element("login-providers").hidden, true);
    assert.equal(element("login-divider-label").textContent, "ou crie sua conta com e-mail");
    assert.equal(element("login-submit").textContent, "Criar conta");
    assert.equal(element("login-submit").disabled, false);
    await element("login-github").dispatch("click");
    assert.match(element("login-message").textContent, /Não foi possível entrar com GitHub: Provedor indisponível/);
    assert.equal(element("login-github").disabled, false);
    assert.equal(oauthOptions.provider, "github");
    assert.equal(oauthOptions.options.redirectTo, "https://example.test/STUCK/");
    await element("login-google").dispatch("click");
    assert.match(element("login-message").textContent, /Não foi possível entrar com Google: Provedor indisponível/);
    assert.equal(oauthOptions.provider, "google");
    assert.equal(oauthOptions.options.redirectTo, "https://example.test/STUCK/");
    oauthFailures.set("github", false);
    await element("login-github").dispatch("click");
    assert.equal(element("login-message").textContent, "Redirecionando para o GitHub...");
    assert.equal(element("login-github").disabled, false);
    oauthFailures.set("google", false);
    pendingOAuthProvider = "google";
    const googleAttempt = element("login-google").dispatch("click");
    assert.equal(element("login-google").disabled, true);
    assert.equal(element("login-github").disabled, true);
    await element("login-github").dispatch("click");
    assert.equal(oauthOptions.provider, "google");
    finishOAuth();
    await googleAttempt;
    pendingOAuthProvider = null;
    assert.equal(element("login-message").textContent, "Redirecionando para o Google...");
    assert.equal(element("login-google").disabled, false);
    assert.equal(element("login-github").disabled, false);
    element("login-email").value = "test@example.test";
    element("login-name").value = "Nome de teste";
    element("login-password").value = "123456";
    await element("login-form").dispatch("submit");
    assert.match(element("login-message").textContent, /Conexão indisponível/);
    assert.equal(element("login-submit").disabled, false);
    failure = false;
    await element("login-form").dispatch("submit");
    assert.equal(signupCredentials.email, "test@example.test");
    assert.equal(signupCredentials.options.emailRedirectTo, "https://example.test/STUCK/");
    assert.equal(signupCredentials.options.data.display_name, "Nome de teste");
    assert.match(element("login-message").textContent, /confirma(r|r a) conta|confirmar a conta/i);
    assert.equal(element("login-submit").disabled, false);
    assert.equal(element("show-login").attributes["aria-pressed"], "true");
    assert.equal(element("signup-name-field").hidden, true);
    assert.equal(element("login-providers").hidden, false);
    assert.equal(element("login-divider-label").textContent, "ou entre com e-mail");
    element("login-password").value = "123456";
    await element("login-form").dispatch("submit");
    assert.equal(destination, "./");
    assert.equal(session.has(client.LOCAL_MODE_KEY), false);
    element("continue-local").dispatch("click");
    assert.equal(session.get(client.LOCAL_MODE_KEY), "1");

    window.location.href = "https://example.test/STUCK/login.html?reset-password=1";
    client.supabase.auth.getSession = async () => ({ data: { session: { user: { id: "1" } } }, error: null });
    let updatedPassword;
    client.supabase.auth.updateUser = async (value) => {
      updatedPassword = value.password;
      return { data: { user: { id: "1" } }, error: null };
    };
    await import("../src/login.js?password-recovery-test");
    assert.equal(element("form-title").textContent, "Defina uma nova senha");
    assert.equal(element("form-description").hidden, false);
    assert.equal(element("login-email").hidden, true);
    assert.equal(element("login-email").required, false);
    assert.equal(element("login-tabs").hidden, true);
    assert.equal(element("login-providers").hidden, true);
    assert.equal(element("forgot-password").hidden, true);
    assert.equal(element("cancel-password-reset").hidden, false);
    element("login-password").value = "new-password";
    await element("login-form").dispatch("submit");
    assert.equal(updatedPassword, "new-password");
    assert.equal(destination, "./");
    element("cancel-password-reset").dispatch("click");
    assert.equal(element("form-title").textContent, "Acesse sua conta");
    window.location.href = "https://example.test/STUCK/login.html?reset-password=1";
    client.supabase.auth.getSession = async () => ({ data: { session: null }, error: null });
    await import("../src/login.js?expired-password-recovery-test");
    await new Promise((resolve) => setImmediate(resolve));
    assert.match(element("login-message").textContent, /inválido ou expirou/);
  } finally {
    if (client) await client.supabase.auth.dispose();
    delete globalThis.window;
    delete globalThis.document;
  }
});
