import { supabase, LOCAL_MODE_KEY } from "./client.js";

const $ = (selector) => document.querySelector(selector);
const form = $("#login-form");
const name = $("#login-name");
const email = $("#login-email");
const password = $("#login-password");
const submit = $("#login-submit");
const googleButton = $("#login-google");
const githubButton = $("#login-github");
const loginTab = $("#show-login");
const signupTab = $("#show-signup");
const message = $("#login-message");
const themeButton = $("#login-theme");
let mode = "login";
let busy = false;
let interacted = false;

function showMessage(text, isError = false) {
  message.textContent = text;
  message.classList.toggle("error", isError);
}

function setMode(nextMode) {
  mode = nextMode;
  interacted = true;
  const signup = mode === "signup";
  $("#signup-name-field").hidden = !signup;
  $("#login-providers").hidden = signup;
  $("#login-divider-label").textContent = signup
    ? "ou crie sua conta com e-mail"
    : "ou entre com e-mail";
  loginTab.setAttribute("aria-pressed", String(!signup));
  signupTab.setAttribute("aria-pressed", String(signup));
  $("#form-title").textContent = signup ? "Crie sua conta" : "Acesse sua conta";
  $("#form-description").textContent = signup
    ? "Informe seu e-mail e escolha uma senha de pelo menos 6 caracteres."
    : "Entre com seu e-mail e sua senha.";
  submit.textContent = signup ? "Criar conta" : "Entrar";
  password.autocomplete = signup ? "new-password" : "current-password";
  showMessage("");
}

function setBusy(next) {
  busy = next;
  submit.disabled = next;
  loginTab.disabled = next;
  signupTab.disabled = next;
  googleButton.disabled = next;
  githubButton.disabled = next;
}

async function withTimeout(promise) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("O servidor não respondeu. Se criou uma conta, confira seu e-mail antes de tentar novamente.")), 25000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function openDashboard() {
  window.sessionStorage.removeItem(LOCAL_MODE_KEY);
  window.location.replace("./");
}

loginTab.addEventListener("click", () => setMode("login"));
signupTab.addEventListener("click", () => setMode("signup"));
async function signInWithProvider(provider) {
  if (busy) return;
  interacted = true;
  setBusy(true);
  const providerName = provider === "google" ? "Google" : "GitHub";
  showMessage(`Redirecionando para o ${providerName}...`);
  try {
    const { error } = await withTimeout(supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: new URL("./", window.location.href).href },
    }));
    if (error) throw error;
  } catch (error) {
    const detail = error.name === "AbortError" || /abort/i.test(error.message)
      ? "O servidor não respondeu. Verifique sua conexão e tente novamente."
      : error.message;
    showMessage(`Não foi possível entrar com ${providerName}: ${detail}`, true);
  } finally {
    setBusy(false);
  }
}

googleButton.addEventListener("click", () => signInWithProvider("google"));
githubButton.addEventListener("click", () => signInWithProvider("github"));

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  interacted = true;
  setBusy(true);
  showMessage(mode === "signup" ? "Criando conta..." : "Entrando...");
  try {
    const credentials = { email: email.value.trim(), password: password.value };
    const result = mode === "signup"
      ? await withTimeout(supabase.auth.signUp({
        ...credentials,
        options: {
          emailRedirectTo: new URL(".", window.location.href).href,
          data: { display_name: name.value.trim() },
        },
      }))
      : await withTimeout(supabase.auth.signInWithPassword(credentials));
    if (result.error) throw result.error;
    if (mode === "signup" && !result.data.session) {
      password.value = "";
      setMode("login");
      showMessage("Confira seu e-mail para confirmar a conta. Depois, entre com sua senha.");
    } else {
      openDashboard();
    }
  } catch (error) {
    const detail = error.name === "AbortError" || /abort/i.test(error.message)
      ? "O servidor não respondeu. Verifique sua conexão e tente novamente."
      : error.message;
    showMessage(`Não foi possível ${mode === "signup" ? "criar a conta" : "entrar"}: ${detail}`, true);
  } finally {
    setBusy(false);
  }
});

$("#continue-local").addEventListener("click", () => {
  try {
    window.sessionStorage.setItem(LOCAL_MODE_KEY, "1");
    window.location.replace("./");
  } catch (error) {
    showMessage(`Não foi possível abrir o histórico local: ${error.message}`, true);
  }
});

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeButton.textContent = theme === "dark" ? "Modo claro" : "Modo escuro";
}

try {
  applyTheme(window.localStorage.getItem("stuck-theme") === "dark" ? "dark" : "light");
} catch (error) {
  applyTheme("light");
  showMessage(`Não foi possível ler o tema salvo: ${error.message}`, true);
}
themeButton.addEventListener("click", () => {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(theme);
  try {
    window.localStorage.setItem("stuck-theme", theme);
  } catch (error) {
    showMessage(`Não foi possível salvar o tema: ${error.message}`, true);
  }
});

supabase.auth.getSession().then(({ data, error }) => {
  if (error) throw error;
  if (data.session?.user && !interacted) openDashboard();
}).catch((error) => {
  if (!interacted) showMessage(`Não foi possível verificar a sessão: ${error.message}`, true);
});
