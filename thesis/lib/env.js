const path = require("node:path");
// Neon CLI writes .env.local; shell environment variables retain precedence.
require("dotenv").config({
  path: [path.join(__dirname, "../.env.local"), path.join(__dirname, "../.env")],
  quiet: true,
});
