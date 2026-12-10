import { createClient } from "../vendor/supabase.js";

async function fetchWithTimeout(input, init = {}) {
  const controller = new AbortController();
  const originalSignal = init.signal ?? (input instanceof Request ? input.signal : undefined);
  const abort = () => controller.abort();
  if (originalSignal?.aborted) abort();
  else originalSignal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 20000);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    originalSignal?.removeEventListener("abort", abort);
  }
}

export const supabase = createClient(
  "https://wzzgxbsccwcmaxglswqt.supabase.co",
  "sb_publishable_6KtBsyNjR2h5DB5mP9GsXg_z16K3XOg",
  { global: { fetch: fetchWithTimeout } },
);

export const LOCAL_MODE_KEY = "stuck-local-mode";
