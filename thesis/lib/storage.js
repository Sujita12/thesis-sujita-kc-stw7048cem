const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID, createHash } = require("node:crypto");
const root = () =>
  path.resolve(
    process.env.POLICYLENS_STORAGE_DIR ||
      path.join(__dirname, "../private-documents"),
  );
function resolve(key) {
  if (!/^[a-f0-9-]{36}\.(txt|pdf|csv|json|png|jpg)$/.test(key))
    throw Error("Invalid storage key");
  return path.join(root(), key);
}
async function put(buffer, type) {
  await fs.mkdir(root(), { recursive: true, mode: 0o700 });
  const key = randomUUID() + "." + type;
  await fs.writeFile(resolve(key), buffer, { flag: "wx", mode: 0o600 });
  return {
    storageReference: key,
    checksum: createHash("sha256").update(buffer).digest("hex"),
    fileSize: buffer.length,
    fileType: type,
  };
}
async function remove(key) {
  await fs.unlink(resolve(key)).catch((e) => {
    if (e.code !== "ENOENT") throw e;
  });
}
module.exports = { put, remove, resolve };
