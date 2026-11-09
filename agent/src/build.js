import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";
import { loadProducts } from "./products.js";
import { readState, readTypes, typeImagePath } from "./store.js";

/**
 * Step 3 of the flow: copy each APPROVED type's image to every product's existing file name, laid out
 * like the bucket (output/files/default-catalog/<categoryId>/<file>.jpg). The database already points at
 * those names, so uploading this folder over the old objects needs no migration.
 */
export async function buildFiles(log) {
  const [{ types }, state, products] = await Promise.all([readTypes(), readState(), loadProducts()]);
  const pathByFile = new Map(products.map((p) => [p.file, p.imagePath]));

  await fs.rm(config.filesDir, { recursive: true, force: true });
  let written = 0;
  let unapproved = 0;
  let noImage = 0;
  for (const type of types) {
    if (!state.approved[type.id]) {
      unapproved += type.files.length;
      continue;
    }
    try {
      await fs.access(typeImagePath(type.id));
    } catch {
      noImage += type.files.length;
      continue;
    }
    for (const file of type.files) {
      const target = path.join(config.filesDir, pathByFile.get(file) ?? `${file}.jpg`);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(typeImagePath(type.id), target);
      written++;
    }
  }
  log(`Wrote ${written} files to output/files. Not written: ${unapproved} in unapproved types, ${noImage} without an image.`);
  return { written, unapproved, noImage };
}
