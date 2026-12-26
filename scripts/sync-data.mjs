// Made by Farbod Yekta.
// Copies data/ into web/ and mobile/, and the shared engine and license check into mobile/.
import { cpSync, copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const dir of ["web/data", "mobile/data"]) cpSync(path.join(root, "data"), path.join(root, dir), { recursive: true });
mkdirSync(path.join(root, "mobile/src"), { recursive: true });
for (const file of ["core.js", "license-core.js"]) copyFileSync(path.join(root, "web", file), path.join(root, "mobile/src", file));
console.log("Synced data/ and the shared engine");
