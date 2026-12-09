/**
 * electron-builder leaves every node_modules folder out of extraResources,
 * filter or not, and the Next standalone server can't start without its
 * own. Copy it in after packing, before the installer is made.
 */
const { cpSync, existsSync } = require("node:fs");
const path = require("node:path");

exports.default = async (context) => {
  const from = path.join(__dirname, "..", ".stage", "server", "node_modules");
  const to = path.join(
    context.appOutDir,
    "resources",
    "server",
    "node_modules",
  );
  if (!existsSync(from))
    throw new Error(`Missing ${from}: run stage.mjs first`);
  cpSync(from, to, { recursive: true, dereference: true });
  console.log(`  • copied the server's node_modules  to=${to}`);
};
