import { supabase, LOCAL_MODE_KEY } from "./client.js";

const $ = (selector) => document.querySelector(selector);
const form = $("#login-form");
const name = $("#login-name");
const email = $("#login-email");
const password = $("#login-password");
const submit = $("#login-submit");
const forgotPassword = $("#forgot-password");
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
  const reset = mode === "reset";
  $("#signup-name-field").hidden = !signup;
  $("#login-tabs").hidden = reset;
  $("#login-providers").hidden = signup || reset;
  $(".login-divider").hidden = reset;
  $("#login-divider-label").textContent = signup ? "ou crie sua conta com e-mail" : "ou entre com e-mail";
  $("#login-email").hidden = reset;
  $('label[for="login-email"]').hidden = reset;
  email.required = !reset;
  $("#login-password-label").textContent = reset ? "Nova senha" : "Senha";
  $("#login-password").placeholder = reset ? "Sua nova senha" : "Sua senha";
  $("#login-password").autocomplete = signup || reset ? "new-password" : "current-password";
  $("#forgot-password").hidden = signup || reset;
  $("#cancel-password-reset").hidden = !reset;
  $("#login-local").hidden = reset;
  loginTab.setAttribute("aria-pressed", String(!signup));
  signupTab.setAttribute("aria-pressed", String(signup));
  $("#form-title").textContent = reset ? "Defina uma nova senha" : signup ? "Crie sua conta" : "Acesse sua conta";
  const description = $("#form-description");
  description.hidden = !signup && !reset;
  description.textContent = reset
    ? "Escolha uma senha nova para acessar sua conta."
    : "Informe seu e-mail e escolha uma senha de pelo menos 6 caracteres.";
  submit.textContent = reset ? "Salvar nova senha" : signup ? "Criar conta" : "Entrar";
  showMessage("");
}

function setBusy(next) {
  busy = next;
  submit.disabled = next;
  loginTab.disabled = next;
  signupTab.disabled = next;
  googleButton.disabled = next;
  githubButton.disabled = next;
  forgotPassword.disabled = next;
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

forgotPassword.addEventListener("click", async () => {
  if (busy) return;
  if (!email.value.trim() || !email.checkValidity()) {
    showMessage("Informe um endereço de e-mail válido para receber o link.", true);
    email.focus();
    return;
  }
  interacted = true;
  setBusy(true);
  showMessage("Enviando instruções de recuperação...");
  try {
    const redirectTo = new URL("./login.html?reset-password=1", window.location.href).href;
    const { error } = await withTimeout(supabase.auth.resetPasswordForEmail(email.value.trim(), { redirectTo }));
    if (error) throw error;
    showMessage("Se houver uma conta com esse e-mail, enviaremos um link para redefinir a senha.");
  } catch (error) {
    const detail = error.name === "AbortError" || /abort/i.test(error.message)
      ? "O servidor não respondeu. Verifique sua conexão e tente novamente."
      : error.message;
    showMessage(`Não foi possível solicitar a recuperação: ${detail}`, true);
  } finally {
    setBusy(false);
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  interacted = true;
  setBusy(true);
  showMessage(mode === "reset" ? "Salvando nova senha..." : mode === "signup" ? "Criando conta..." : "Entrando...");
  try {
    const credentials = { email: email.value.trim(), password: password.value };
    let result;
    if (mode === "reset") {
      result = await withTimeout(supabase.auth.updateUser({ password: password.value }));
    } else if (mode === "signup") {
      result = await withTimeout(supabase.auth.signUp({
        ...credentials,
        options: {
          emailRedirectTo: new URL(".", window.location.href).href,
          data: { display_name: name.value.trim() },
        },
      }));
    } else {
      result = await withTimeout(supabase.auth.signInWithPassword(credentials));
    }
    if (result.error) throw result.error;
    if (mode === "reset") {
      showMessage("Senha redefinida com sucesso. Abrindo sua conta...");
      openDashboard();
    } else if (mode === "signup" && !result.data.session) {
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
    const action = mode === "reset" ? "salvar a nova senha" : mode === "signup" ? "criar a conta" : "entrar";
    showMessage(`Não foi possível ${action}: ${detail}`, true);
  } finally {
    setBusy(false);
  }
});

if (new URL(window.location.href).searchParams.get("reset-password") === "1") {
  setMode("reset");
}

$("#continue-local").addEventListener("click", () => {
  try {
    window.sessionStorage.setItem(LOCAL_MODE_KEY, "1");
    window.location.replace("./");
  } catch (error) {
    showMessage(`Não foi possível abrir o histórico local: ${error.message}`, true);
  }
});

$("#cancel-password-reset").addEventListener("click", () => setMode("login"));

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
  if (mode === "reset" && !data.session?.user) {
    showMessage("Este link de recuperação é inválido ou expirou. Solicite um novo link.", true);
  }
}).catch((error) => {
  if (mode === "reset") showMessage(`Não foi possível verificar o link de recuperação: ${error.message}`, true);
  else if (!interacted) showMessage(`Não foi possível verificar a sessão: ${error.message}`, true);
});
