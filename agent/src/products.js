import fs from "node:fs/promises";
import { config } from "./config.js";

/** Minimal RFC 4180 parser: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (c !== "\r") field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** [{ file, name, category, categoryId, imagePath }] from data/products.csv (see scripts/export-products.sh). */
export async function loadProducts() {
  const [header, ...rows] = parseCsv(await fs.readFile(config.productsCsv, "utf8"));
  const col = Object.fromEntries(header.map((h, i) => [h.trim(), i]));
  return rows
    .filter((r) => r.length > 1)
    .map((r) => ({
      file: r[col.file],
      name: r[col.name],
      category: r[col.category],
      categoryId: r[col.category_id],
      imagePath: r[col.image_path],
    }));
}
