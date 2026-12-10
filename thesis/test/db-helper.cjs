function adapter(db) {
  let tail = Promise.resolve();
  const query = (sql, args) =>
    !args &&
    (sql.startsWith("CREATE TABLE documents") ||
      sql.startsWith("CREATE FUNCTION"))
      ? db.exec(sql)
      : db.query(sql, args);
  return {
    query,
    async connect() {
      let unlock;
      const next = new Promise((r) => (unlock = r));
      const prev = tail;
      tail = next;
      await prev;
      return { query, release: unlock };
    },
    end: () => db.close(),
  };
}
module.exports = { adapter };
