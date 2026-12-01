// Run by the OWNER himself, on his own computer:   node tools/set-owner-secrets.mjs
//   node tools/set-owner-secrets.mjs --email-only     (change only the email the sign-in code goes to)
// It sets the Worker secrets of the owner area (src/owner.js) so that nothing secret is ever written to a file, a command line or git:
//   1. makes a 5-word diceware password with crypto.randomInt from the EFF large word list (downloaded now, checked to have 7,776 lines)
//   2. prints the password ONCE for you to save in your password manager (it is not stored anywhere, only its salted SHA-256 is)
//   3. pipes OWNER_PASS_HASH (sha256:<salt hex>:<hash hex>) and a random SESSION_SECRET into `wrangler secret put` through stdin
//   4. asks you to type your email and pipes it into `wrangler secret put OWNER_EMAIL`
// Needs `wrangler login` done once (npx wrangler login) and `npm install` in this folder. The sign-in code goes to that email, which must be a VERIFIED
// destination address of Cloudflare Email Routing for earthdar.com (dashboard > Email > Email Routing > Destination addresses).
import { randomInt, randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import readline from "node:readline/promises";
import { parseWordlist, makePassphrase, makePasswordHash } from "../src/owner-lib.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const wrangler = path.join(root, "node_modules", "wrangler", "bin", "wrangler.js");
const WORDLIST = "https://www.eff.org/files/2016/07/18/eff_large_wordlist.txt";
const emailOnly = process.argv.includes("--email-only");

if (!existsSync(wrangler)) { console.error("Run `npm install` in " + root + " first (wrangler is missing)."); process.exit(1); }

/** wrangler secret put NAME, with the value on stdin (never on the command line) */
function putSecret(name, value) {
  const r = spawnSync(process.execPath, [wrangler, "secret", "put", name], { cwd: root, input: value, stdio: ["pipe", "inherit", "inherit"] });
  if (r.status !== 0) throw new Error("wrangler secret put " + name + " failed (exit " + r.status + ")");
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
try {
  if (!emailOnly) {
    process.stdout.write("Downloading the EFF word list ... ");
    const res = await fetch(WORDLIST);
    if (!res.ok) throw new Error("could not download the word list (HTTP " + res.status + ")");
    const words = parseWordlist(await res.text());   // throws unless it has exactly 7776 lines
    console.log("ok, " + words.length + " words.");

    const password = makePassphrase(words, randomInt, 5);
    const hash = await makePasswordHash(password, new Uint8Array(randomBytes(16)));
    const sessionSecret = randomBytes(32).toString("hex");

    console.log("\n  YOUR EARTHDAR OWNER PASSWORD (shown once, save it in your password manager now):\n");
    console.log("      " + password + "\n");
    await rl.question("Press Enter when it is saved. The screen is cleared after that. ");
    process.stdout.write("\x1b[2J\x1b[3J\x1b[H");

    console.log("Setting OWNER_PASS_HASH ...");
    putSecret("OWNER_PASS_HASH", hash);
    console.log("Setting SESSION_SECRET ...");
    putSecret("SESSION_SECRET", sessionSecret);
  }

  let email = "";
  while (!/^[^\s<>"'@]+@[^\s<>"'@]+\.[^\s<>"'@]+$/.test(email)) email = (await rl.question("Type the email the sign-in code should go to: ")).trim();
  console.log("Setting OWNER_EMAIL ...");
  putSecret("OWNER_EMAIL", email);
  email = "";

  console.log("\nDone. The owner area works once all three secrets exist and the Worker is deployed (npm run deploy).");
  console.log("Next: make sure that email is a verified Email Routing destination address for earthdar.com. Sign in at https://earthdar.com/owner");
} catch (e) {
  console.error("\nStopped: " + e.message);
  console.error("The owner area stays closed until OWNER_PASS_HASH, SESSION_SECRET and OWNER_EMAIL are all set. Run this again to start over (it makes a new password).");
  process.exitCode = 1;
} finally {
  rl.close();
}
