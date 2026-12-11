export function fakeCloud() {
  const rows = new Map();
  const debtRows = new Map();
  const photos = new Map();
  const client = {
    rows,
    debtRows,
    photos,
    failReads: false,
    failWrites: false,
    beforeWrite: null,
    failPhotoRead: false,
    failPhotoWrite: false,
    beforePhotoRead: null,
    beforePhotoWrite: null,
    storage: {
      from(bucket) {
        if (bucket !== "stuck-profile-photos") throw new Error("Unexpected bucket");
        return {
          async list(userId) {
            if (client.beforePhotoRead) await client.beforePhotoRead();
            if (client.failPhotoRead) return { data: null, error: { message: "falha ao consultar foto" } };
            return { data: photos.has(`${userId}/avatar`) ? [{ name: "avatar" }] : [], error: null };
          },
          async download(path) {
            return { data: photos.get(path), error: null };
          },
          async upload(path, file) {
            if (client.beforePhotoWrite) await client.beforePhotoWrite();
            if (client.failPhotoWrite) return { error: { message: "falha ao salvar foto" } };
            photos.set(path, file);
            return { error: null };
          },
        };
      },
    },
    from(table) {
      const rows = table === "stuck_debts" ? debtRows : client.rows;
      return {
        select() {
          let id;
          return {
            eq(_column, value) { id = value; return this; },
            async maybeSingle() {
              if (client.failReads) return { data: null, error: { message: "falha de leitura" } };
              return { data: structuredClone(rows.get(id) ?? null), error: null };
            },
          };
        },
        async insert({ user_id, revision, records }) {
          if (client.beforeWrite) await client.beforeWrite();
          if (client.failWrites) return { error: { message: "falha de gravação" } };
          if (rows.has(user_id)) return { error: { code: "23505", message: "duplicate" } };
          rows.set(user_id, { revision, records: structuredClone(records) });
          return { error: null };
        },
        update({ revision, records }) {
          const conditions = {};
          return {
            eq(column, value) { conditions[column] = value; return this; },
            select() { return this; },
            async maybeSingle() {
              if (client.beforeWrite) await client.beforeWrite();
              if (client.failWrites) return { data: null, error: { message: "falha de gravação" } };
              const row = rows.get(conditions.user_id);
              if (!row || row.revision !== conditions.revision) return { data: null, error: null };
              rows.set(conditions.user_id, { revision, records: structuredClone(records) });
              return { data: { revision }, error: null };
            },
          };
        },
      };
    },
  };
  return client;
}
