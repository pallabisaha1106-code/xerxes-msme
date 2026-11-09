import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";
import { config, requireKey } from "./config.js";
import { loadProducts } from "./products.js";
import { writeState, writeTypes } from "./store.js";

const GroupingSchema = z.object({
  types: z.array(
    z.object({
      id: z.string().describe("short lowercase slug, e.g. wheat-atta"),
      label: z.string().describe("short human label, e.g. Wheat atta"),
      subject: z
        .string()
        .describe(
          "one sentence saying what to photograph for this type, for an image prompt. For loose food " +
            "commodities (rice, wheat, atta/flour, besan, dal, pulses, spices, sugar, salt, tea) describe the FOOD " +
            "ITSELF, not a pack, e.g. 'a heap of golden whole wheat grains in a small white bowl' or " +
            "'long-grain basmati rice in a steel bowl'. For items that only exist packaged (toothpaste, shampoo, " +
            "detergent, biscuits, bottled oil) describe a plain unlabelled one, e.g. 'a plain white toothpaste tube'. " +
            "No brand names, no text.",
        ),
      files: z.array(z.string()).describe("the `file` ids of the products that belong to this type"),
    }),
  ),
});

const SYSTEM = `You group grocery and household products from ONE shop category into "types".
Products of the same type look alike as packs (for example all wheat atta brands, all toothpastes).
Rules:
- Aim for roughly 2-6 types per category; never put every product in its own type unless they truly look different.
- Never use brand names in a type id, label or subject.
- Prefer a picture of the food itself over its packaging whenever the product is a loose commodity.
- Every product file id must appear in exactly one type.`;

const slug = (s) =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

async function groupCategory(model, category, products) {
  const list = products.map((p) => `${p.file}: ${p.name}`).join("\n");
  const result = await model.invoke([
    ["system", SYSTEM],
    ["human", `Category: ${category}\nProducts (file id: name):\n${list}`],
  ]);
  const wanted = new Set(products.map((p) => p.file));
  const seen = new Set();
  const types = [];
  for (const t of result.types) {
    const files = t.files.filter((f) => wanted.has(f) && !seen.has(f));
    files.forEach((f) => seen.add(f));
    if (files.length) types.push({ id: t.id, label: t.label, subject: t.subject, files });
  }
  const missing = products.filter((p) => !seen.has(p.file)).map((p) => p.file);
  if (missing.length) {
    types.push({
      id: "other",
      label: "Other",
      subject: `a plain unbranded generic ${category.toLowerCase()} product pack`,
      files: missing,
    });
  }
  return types;
}

/** Step 1 of the flow: products.csv -> output/types.json (one LangChain structured-output call per category). */
export async function groupProducts(log, mode = "type") {
  const products = await loadProducts();
  if (mode === "product") {
    // Branded mode: one entry per product, named as in the catalogue (brand included). No chat call needed.
    const types = products.map((p) => ({
      id: p.file,
      label: p.name,
      subject: p.name,
      category: p.category,
      categoryId: p.categoryId,
      files: [p.file],
      branded: true,
    }));
    await writeTypes({ types });
    await writeState({ approved: {} });
    log(`Done: ${types.length} products, one branded image each (stamped "AI generated").`);
    return;
  }
  requireKey();
  const byCategory = new Map();
  for (const p of products) {
    if (!byCategory.has(p.category)) byCategory.set(p.category, { categoryId: p.categoryId, products: [] });
    byCategory.get(p.category).products.push(p);
  }

  const model = config.dryRun
    ? null
    : new ChatOpenAI({ model: config.chatModel, temperature: 0, apiKey: config.apiKey }).withStructuredOutput(
        GroupingSchema,
      );

  const types = [];
  let n = 0;
  for (const [category, { categoryId, products: items }] of byCategory) {
    log(`Grouping ${++n}/${byCategory.size}: ${category} (${items.length} products)`);
    const grouped = config.dryRun
      ? [{ id: "all", label: category, subject: `a plain unbranded ${category.toLowerCase()} product pack`, files: items.map((p) => p.file) }]
      : await groupCategory(model, category, items);
    const used = new Set();
    for (const t of grouped) {
      let id = `${slug(category)}--${slug(t.id) || "type"}`;
      while (used.has(id)) id += "-2";
      used.add(id);
      types.push({ id, label: t.label, subject: t.subject, category, categoryId, files: t.files });
    }
  }

  await writeTypes({ types });
  await writeState({ approved: {} });
  log(`Done: ${types.length} types for ${products.length} products. Review output/types.json if you want to edit it.`);
}
