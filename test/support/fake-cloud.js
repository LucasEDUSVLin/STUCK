export function fakeCloud() {
  const rows = new Map();
  const client = {
    rows,
    failReads: false,
    failWrites: false,
    beforeWrite: null,
    from() {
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
