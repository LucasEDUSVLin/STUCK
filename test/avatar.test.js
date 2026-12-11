import test from "node:test";
import assert from "node:assert/strict";
import { avatarFallback, readAvatar, saveAvatar } from "../src/avatar.js";
import { fakeCloud } from "./support/fake-cloud.js";
import { createClient } from "../vendor/supabase.js";

test("uses a stable pastel color and the name's first character, falling back to email", () => {
  const user = { id: "one", email: "person@example.test", user_metadata: { display_name: "  Érica " } };
  assert.equal(avatarFallback(user).initial, "É");
  assert.equal(avatarFallback(user).color, avatarFallback(user).color);
  assert.equal(avatarFallback({ ...user, user_metadata: {} }).initial, "P");
});

test("uses the shipped Supabase client for private uploads and downloads", async () => {
  const requests = [];
  const client = createClient("https://example.test", "public-key", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (url, init) => {
      requests.push({ url: String(url), init });
      if (String(url).includes("/object/list/")) {
        return new Response(JSON.stringify([{ name: "avatar" }]), { headers: { "content-type": "application/json" } });
      }
      if (init.method === "GET") return new Response(new Blob(["photo"], { type: "image/png" }));
      return new Response(JSON.stringify({ Key: "user/avatar" }), { headers: { "content-type": "application/json" } });
    } },
  });
  const original = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async () => ({ close() {} });
  try {
    await saveAvatar(client, "user", new Blob(["photo"], { type: "image/png" }));
    assert.equal(await (await readAvatar(client, "user")).text(), "photo");
    const upload = requests.find(({ init }) => init.method === "POST" && !String(init.body).startsWith("{"));
    assert.ok(upload);
    assert.match(upload.url, /\/stuck-profile-photos\/user\/avatar$/);
    assert.equal(new Headers(upload.init.headers).get("x-upsert"), "true");
    const download = requests.find(({ init }) => init.method === "GET");
    assert.match(download.url, /\/stuck-profile-photos\/user\/avatar\?cacheNonce=/);
    assert.equal(download.init.cache, "no-store");
  } finally {
    await client.auth.dispose();
    if (original) globalThis.createImageBitmap = original;
    else delete globalThis.createImageBitmap;
  }
});

test("saves and replaces only valid images in the account's private path", async () => {
  const client = fakeCloud();
  const original = globalThis.createImageBitmap;
  let closed = 0;
  globalThis.createImageBitmap = async () => ({ close: () => { closed += 1; } });
  try {
    assert.equal(await readAvatar(client, "user-a"), null);
    await assert.rejects(saveAvatar(client, "user-a", new Blob(["x"], { type: "image/svg+xml" })), /JPEG, PNG ou WebP/);
    await assert.rejects(saveAvatar(client, "user-a", new Blob([], { type: "image/png" })), /até 3 MB/);
    await assert.rejects(saveAvatar(client, "user-a", new Blob([new Uint8Array(3 * 1024 * 1024 + 1)], { type: "image/png" })), /até 3 MB/);
    const first = new Blob(["first"], { type: "image/png" });
    const second = new Blob(["second"], { type: "image/jpeg" });
    await saveAvatar(client, "user-a", first);
    await saveAvatar(client, "user-a", second);
    assert.equal(closed, 2);
    assert.equal(await (await readAvatar(client, "user-a")).text(), "second");
    assert.equal(await readAvatar(client, "user-b"), null);
    client.failPhotoWrite = true;
    await assert.rejects(saveAvatar(client, "user-a", first), /falha ao salvar foto/);
    assert.equal(await (await readAvatar(client, "user-a")).text(), "second");
    client.failPhotoRead = true;
    await assert.rejects(readAvatar(client, "user-a"), /falha ao consultar foto/);
    globalThis.createImageBitmap = async () => { throw new Error("invalid image"); };
    await assert.rejects(saveAvatar(client, "user-a", first), /arquivo válido/);
  } finally {
    if (original) globalThis.createImageBitmap = original;
    else delete globalThis.createImageBitmap;
  }
});
