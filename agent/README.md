# Image agent

Local tool that fixes the blurry grocery starter-catalogue photos. The 195 current files are 42px wide, so
they cannot be sharpened. This tool groups the products into types, generates one clean, **unbranded** image
per type (600x800 jpeg), and writes it out under every product's existing file name, so the database needs
no change.

It is separate from the other apps: nothing in `backend`, `frontend-web` or `marketplace-web` depends on it.
It runs on localhost only, has no login, and is never deployed.

## Setup

```bash
cd agent
npm install
cp .env.example .env     # then put your OpenAI key in .env (never commit it, never paste it in chat)
npm start                # http://localhost:4000
```

`.env` settings (all optional except the key): `CHAT_MODEL` (default `gpt-4o-mini`), `IMAGE_MODEL` (default
`gpt-image-1`), `IMAGE_QUALITY` (`low`/`medium`/`high`, billed per image), `MAX_IMAGES` (cap per run,
default 60), `PORT`.

`DRY_RUN=1 npm start` makes no OpenAI calls: grouping is per category and images are grey placeholders.
Use it to try the portal for free. Delete `output/` afterwards, otherwise the placeholders count as
"already generated".

## The flow (portal buttons)

| Step | What it does | Writes |
|---|---|---|
| 1 Group products | A LangChain structured-output call per category turns the product names into types (for example wheat atta, besan, maida), each with a one-line brand-free description | `output/types.json` |
| 2 Generate images | A LangChain tool (`generate_type_image`) calls the OpenAI image API for types that have no image yet, "this run" at a time. Start with 3 and look before generating more | `output/types/<type>.jpg` |
| Approve / Redo | Look at each image in the gallery. Approve the good ones, Redo the rest (a redone image needs approving again) | `output/state.json` |
| 3 Build files | Copies each **approved** type's image to every product's file name, laid out like the bucket | `output/files/default-catalog/<categoryId>/<file>.jpg` |

`output/types.json` can be edited by hand (rename a type, move a product, change a description), then
reload the page. Re-running "Group products" replaces it and clears approvals.

`data/products.csv` is a snapshot of the 195 products that have a starter image. Refresh it with
`./scripts/export-products.sh` (reads the local Docker Postgres).

## Branded mode

The dropdown next to "Group products" has two modes:

- **Generic, per type** (default): one unbranded image per type, shared by its products.
- **Branded, per product (AI-marked)**: one realistic image per product, using the catalogue name
  (for example "Aashirvaad Atta") so the brand and product name appear on the pack. Every image gets a small
  "AI generated" label burned into it. This is 195 images, all billed: use the "this run" box and consider
  `IMAGE_MODEL=gpt-image-1-mini`. The model often misspells brand text or invents the pack design, so check each
  image before approving, and have the trademark question reviewed before publishing.

Switching mode means pressing "Group products" again, which replaces `output/types.json` and clears approvals.
Images already in `output/types` are reused when their id matches, so use Redo or delete them.

## Uploading (manual, on purpose)

The agent never holds Google credentials. When `output/files` looks right, upload it yourself over the
old objects, as the account that owns the new project:

```bash
gcloud storage rsync -r agent/output/files/default-catalog gs://neighbourly_document/default-catalog --project neighbourly-513106
```

Run it from the repo root. It only adds or overwrites objects; it does not delete anything. The backend
serves `/media` with a 7-day public cache, so browsers that already loaded an old image may keep showing it
for up to a week.

## Notes

- Image models can draw stray text or logos despite the prompt. That is what the Approve / Redo step is for.
- Check your OpenAI plan's price per image before a full run. `MAX_IMAGES` and the "this run" box limit spend.
