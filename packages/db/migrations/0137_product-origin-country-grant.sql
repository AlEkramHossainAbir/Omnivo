-- Step 46: the shop shows where a product was made (docs/step-46-country-badge.en.md).
-- Safe while the old API still runs: it never reads the new column.

-- omnivo_public reads products by named columns (never the cost or the notes), so a new column the
-- shop's lists select needs its own grant. Without it every list of every shop answers 500.
-- omnivo_shop gets it too (0071: INHERIT TRUE). storefront_order_lines needs none: omnivo_shop's
-- grants there are on the whole table.
GRANT SELECT (origin_country) ON products TO omnivo_public;
