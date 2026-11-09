import fs from "node:fs/promises";
import { tool } from "@langchain/core/tools";
import OpenAI from "openai";
import sharp from "sharp";
import { z } from "zod";
import { config, requireKey } from "./config.js";
import { typeImagePath } from "./store.js";

export const buildPrompt = (subject, branded = false) =>
  branded
    ? `Realistic, high-quality studio product photo of "${subject}" as sold in Indian grocery stores: ` +
      "the retail pack in its typical branded packaging, with the brand name and product name clearly legible on the front. " +
      "Single pack centred, front view, soft even studio lighting, pure white seamless background, " +
      "generous empty margin around it, no props, no hands."
    : `Clean studio photo of ${subject}. Show exactly this subject. ` +
      "No text, no logos, no labels and no brand names anywhere. " +
      "Single subject centred, soft even studio lighting, pure white seamless background, " +
      "generous empty margin around it, no props, no hands.";

const aiLabel = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${config.outWidth}" height="${config.outHeight}">` +
    `<rect x="${config.outWidth / 2 - 70}" y="${config.outHeight - 52}" width="140" height="30" rx="15" fill="#000" fill-opacity="0.6"/>` +
    `<text x="${config.outWidth / 2}" y="${config.outHeight - 31}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="16" fill="#fff">AI generated</text></svg>`,
);

/** Burns an "AI generated" label into the image so it travels with the file. */
const markAi = (jpeg) => sharp(jpeg).composite([{ input: aiLabel }]).jpeg({ quality: 88 }).toBuffer();

const toJpeg = (buffer) =>
  sharp(buffer)
    .resize(config.outWidth, config.outHeight, { fit: "cover" })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 88 })
    .toBuffer();

const escapeXml = (s) => s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]);

/** DRY_RUN only: a grey card with the subject text, so the portal can be tried without calling OpenAI. */
function placeholder(subject) {
  const lines = subject.match(/.{1,34}(\s|$)/g) ?? [subject];
  const text = lines
    .slice(0, 6)
    .map((l, i) => `<text x="300" y="${330 + i * 34}" text-anchor="middle" font-size="26" fill="#555">${escapeXml(l.trim())}</text>`)
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${config.outWidth}" height="${config.outHeight}">
    <rect width="100%" height="100%" fill="#eceff1"/>
    <text x="300" y="260" text-anchor="middle" font-size="22" fill="#90a4ae">DRY RUN - placeholder</text>${text}</svg>`;
  return toJpeg(Buffer.from(svg));
}

let client;

/**
 * LangChain tool: generates one image for a product type and saves it to output/types/<id>.jpg
 * (600x800 jpeg). Exposed as a tool so an agent can call it; the portal invokes it directly.
 */
export const generateTypeImage = tool(
  async ({ id, subject, branded }) => {
    requireKey();
    let jpeg;
    if (config.dryRun) {
      jpeg = await placeholder(subject);
    } else {
      client ??= new OpenAI({ apiKey: config.apiKey });
      let res;
      try {
        res = await client.images.generate({
          model: config.imageModel,
          prompt: buildPrompt(subject, branded),
          size: "1024x1536",
          quality: config.imageQuality,
          n: 1,
        });
      } catch (err) {
        // Say where the request went and what came back; never the key.
        throw new Error(
          `${err.message} [model=${config.imageModel} base=${client.baseURL} status=${err.status} ` +
            `code=${err.code} type=${err.type} request=${err.requestID ?? err.request_id}]`,
        );
      }
      jpeg = await toJpeg(Buffer.from(res.data[0].b64_json, "base64"));
    }
    if (branded) jpeg = await markAi(jpeg);
    await fs.mkdir(config.typesDir, { recursive: true });
    await fs.writeFile(typeImagePath(id), jpeg);
    return `saved ${id}.jpg`;
  },
  {
    name: "generate_type_image",
    description: "Generate one clean, unbranded product image for a product type and save it as a 600x800 jpeg.",
    schema: z.object({
      id: z.string().describe("the type id, used as the file name"),
      subject: z.string().describe("what to photograph, or the product name when branded"),
      branded: z.boolean().optional().describe("true: realistic branded pack stamped 'AI generated'"),
    }),
  },
);
