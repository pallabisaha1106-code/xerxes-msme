import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return fallback;
    throw err;
  }
}

async function writeJson(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(value, null, 2));
}

/** { types: [{ id, label, subject, category, categoryId, files: [file stems] }] } - safe to edit by hand. */
export const readTypes = () => readJson(config.typesJson, { types: [] });
export const writeTypes = (value) => writeJson(config.typesJson, value);

/** { approved: { [typeId]: true } } */
export const readState = () => readJson(config.stateJson, { approved: {} });
export const writeState = (value) => writeJson(config.stateJson, value);

export const typeImagePath = (id) => path.join(config.typesDir, `${id}.jpg`);

/** mtime in ms of a type's image, or null when it has not been generated. */
export async function imageVersion(id) {
  try {
    return (await fs.stat(typeImagePath(id))).mtimeMs;
  } catch {
    return null;
  }
}
