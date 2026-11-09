import express from "express";
import { buildFiles } from "./build.js";
import { config, requireKey } from "./config.js";
import { groupProducts } from "./group.js";
import { generateTypeImage } from "./image.js";
import { getJob, startJob } from "./jobs.js";
import { imageVersion, readState, readTypes, writeState } from "./store.js";

const app = express();
app.use(express.json());
app.use(express.static(config.publicDir));
app.use("/types", express.static(config.typesDir));

const busy = (res) => res.status(409).json({ error: "Another task is still running." });

/** Starts a job, or answers 409 / 400 itself. */
function run(res, name, task) {
  try {
    requireKey();
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
  return startJob(name, task) ? res.json({ started: name }) : busy(res);
}

async function generate(ids, log) {
  const { types } = await readTypes();
  const byId = new Map(types.map((t) => [t.id, t]));
  let failures = 0;
  for (const [i, id] of ids.entries()) {
    const type = byId.get(id);
    if (!type) continue;
    log(`Generating ${i + 1}/${ids.length}: ${type.label} (${type.category})`);
    try {
      await generateTypeImage.invoke({ id: type.id, subject: type.subject, branded: Boolean(type.branded) });
      failures = 0;
      // A fresh image has to be looked at again.
      const state = await readState();
      delete state.approved[id];
      await writeState(state);
    } catch (err) {
      log(`  failed: ${err.message}`);
      if (++failures >= 3) throw new Error("3 failures in a row - stopping. Check the key, quota and model name.");
    }
  }
  log("Done.");
}

app.get("/api/state", async (_req, res) => {
  const [{ types }, state] = await Promise.all([readTypes(), readState()]);
  const withImages = await Promise.all(
    types.map(async (t) => ({
      id: t.id,
      label: t.label,
      subject: t.subject,
      category: t.category,
      products: t.files.length,
      files: t.files,
      image: await imageVersion(t.id),
      approved: Boolean(state.approved[t.id]),
    })),
  );
  res.json({
    config: {
      dryRun: config.dryRun,
      hasKey: Boolean(config.apiKey),
      chatModel: config.chatModel,
      imageModel: config.imageModel,
      imageQuality: config.imageQuality,
      maxImages: config.maxImages,
    },
    types: withImages,
  });
});

app.get("/api/job", (_req, res) => res.json(getJob()));

app.post("/api/group", (req, res) =>
  run(res, "group", (log) => groupProducts(log, req.body?.mode === "product" ? "product" : "type")),
);

app.post("/api/generate", async (req, res) => {
  const { types } = await readTypes();
  const limit = Math.min(Math.max(Number(req.body?.limit) || 3, 1), config.maxImages);
  const todo = [];
  for (const t of types) if ((await imageVersion(t.id)) === null) todo.push(t.id);
  const ids = todo.slice(0, limit);
  if (!ids.length) return res.status(400).json({ error: "Nothing to generate: every type already has an image (or run Group first)." });
  run(res, "generate", (log) => generate(ids, log));
});

app.post("/api/regenerate/:id", (req, res) => run(res, "regenerate", (log) => generate([req.params.id], log)));

app.post("/api/approve/:id", async (req, res) => {
  const state = await readState();
  if (req.body?.approved) state.approved[req.params.id] = true;
  else delete state.approved[req.params.id];
  await writeState(state);
  res.json({ ok: true });
});

app.post("/api/approve-all", async (_req, res) => {
  const [{ types }, state] = await Promise.all([readTypes(), readState()]);
  for (const t of types) if ((await imageVersion(t.id)) !== null) state.approved[t.id] = true;
  await writeState(state);
  res.json({ ok: true });
});

app.post("/api/build", (_req, res) => (startJob("build", buildFiles) ? res.json({ started: "build" }) : busy(res)));

app.listen(config.port, () => {
  const mode = config.dryRun ? "DRY RUN (no OpenAI calls)" : config.apiKey ? "live" : "NO API KEY - set OPENAI_API_KEY in agent/.env";
  console.log(`Image agent portal: http://localhost:${config.port}  [${mode}]`);
});
