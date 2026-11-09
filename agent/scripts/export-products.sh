#!/usr/bin/env bash
# One-off export of the starter-catalogue products that have an image, so the agent
# does not need database access. Reads the local Docker Postgres used for development.
set -euo pipefail

CONTAINER="${POSTGRES_CONTAINER:-xerxes-msme-postgres}"
DB_USER="${DB_USER:-postgres}"
DB_NAME="${DB_NAME:-xerxes_msme}"
OUT="$(cd "$(dirname "$0")/.." && pwd)/data/products.csv"

docker exec "$CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -c "
COPY (
  SELECT regexp_replace(p.image_path, '^.*/|\.[A-Za-z0-9]+\$', '', 'g') AS file,
         p.name,
         c.name AS category,
         c.id   AS category_id,
         p.image_path
  FROM default_products p
  JOIN default_product_categories c ON c.id = p.default_product_category_id
  WHERE p.image_path IS NOT NULL
  ORDER BY c.name, p.display_order, p.name
) TO STDOUT WITH CSV HEADER" > "$OUT"

echo "Wrote $(($(wc -l < "$OUT") - 1)) products to $OUT"
