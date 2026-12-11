const BUCKET = "stuck-profile-photos";
const MAX_SIZE = 3 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];
const COLORS = ["#f8d7dc", "#d9e8fa", "#d8efdf", "#f7e6bf", "#e7dcf8", "#f7ded0"];

export function avatarFallback(user) {
  const name = typeof user.user_metadata?.display_name === "string" ? user.user_metadata.display_name.trim() : "";
  const label = name || user.email || "Conta";
  const initial = Array.from(label)[0].toLocaleUpperCase("pt-BR");
  const hash = Array.from(user.id).reduce((value, char) => (value * 31 + char.codePointAt(0)) >>> 0, 0);
  return { initial, color: COLORS[hash % COLORS.length] };
}

export async function readAvatar(client, userId) {
  const bucket = client.storage.from(BUCKET);
  const { data: entries, error: listError } = await bucket.list(userId, { search: "avatar", limit: 100 });
  if (listError) throw new Error(`Não foi possível consultar a foto: ${listError.message}`);
  if (!entries.some((entry) => entry.name === "avatar")) return null;
  const { data, error } = await bucket.download(`${userId}/avatar`, { cacheNonce: String(Date.now()) }, { cache: "no-store" });
  if (error) throw new Error(`Não foi possível carregar a foto: ${error.message}`);
  return data;
}

export async function saveAvatar(client, userId, file) {
  if (!TYPES.includes(file.type)) throw new Error("Escolha uma imagem JPEG, PNG ou WebP.");
  if (!file.size || file.size > MAX_SIZE) throw new Error("A imagem deve ter até 3 MB e não pode estar vazia.");
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Não foi possível abrir esta imagem. Escolha um arquivo válido.");
  }
  bitmap.close();
  const { error } = await client.storage.from(BUCKET).upload(`${userId}/avatar`, file, {
    upsert: true,
    contentType: file.type,
    cacheControl: "0",
  });
  if (error) throw new Error(`Não foi possível salvar a foto: ${error.message}`);
}
