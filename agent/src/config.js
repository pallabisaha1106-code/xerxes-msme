import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Always agent/.env, whatever directory the server is started from.
dotenv.config({ path: path.join(root, ".env"), quiet: true });
const output = path.join(root, "output");

export const config = {
  root,
  productsCsv: path.join(root, "data", "products.csv"),
  typesDir: path.join(output, "types"),
  // Mirrors the bucket layout (default-catalog/<categoryId>/<file>.jpg) so it can be synced as is.
  filesDir: path.join(output, "files"),
  typesJson: path.join(output, "types.json"),
  stateJson: path.join(output, "state.json"),
  publicDir: path.join(root, "public"),
  port: Number(process.env.PORT ?? 4000),
  apiKey: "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",
  chatModel: process.env.CHAT_MODEL ?? "gpt-4o-mini",
  imageModel: process.env.IMAGE_MODEL ?? "gpt-image-1-mini",
  imageQuality: process.env.IMAGE_QUALITY ?? "medium",
  maxImages: Number(process.env.MAX_IMAGES ?? 60),
  dryRun: process.env.DRY_RUN === "1",
  outWidth: 600,
  outHeight: 800,
};

/** Throws a readable error when a real (non dry-run) OpenAI call is about to happen without a key. */
export function requireKey() {
  if (!config.dryRun && !config.apiKey) {
    throw new Error("OPENAI_API_KEY is missing - add it to agent/.env (or set DRY_RUN=1 to try the portal without OpenAI).");
  }
}
