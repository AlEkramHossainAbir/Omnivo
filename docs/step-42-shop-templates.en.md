# Step 42: One shop template per workspace

Before this step, an owner picked the shop's template (called a "design" in the code) in the ERP. Classic was open to
every shop, and the team could give a shop Bento as an extra choice. So Sunan Mart, a Bento shop, still saw Classic
and could switch to it by one click. Now each workspace has exactly one template, and only a super admin picks it, on
the console's Templates page. The owner sees that one template and no other.

## 42.0 Decisions (2026-12-24)

| #   | Decision |
| --- | -------- |
| T1  | **One template per workspace.** A workspace with none given is on Classic. |
| T2  | **Only a super admin changes it** (`platform.designs.manage`), and each change needs a reason of 10 to 500 characters. The reason goes to the platform's audit log. |
| T3  | **A change moves only the template.** Colors, logo, products, orders, pages and settings stay. So the old question "Use Bento's colors too" is gone. The owner can still press "Use the default colors". |
| T4  | **Data that only one template shows is kept.** Bento's tiles and promise cards are hidden on Classic, not deleted. They come back when the shop goes back to Bento. |
| T5  | **The ERP's Design card stays, but only shows.** The owner sees the name and the picture of their own template. |

## 42.1 How it works

- **Where the template is kept.** Once a shop is set up, `storefront_settings.design` is the one truth, as before. The
  shop itself (`apps/shop`) reads it and has no change in this step.
- **Before the shop is set up**, there is no settings row to write to. The team's choice then waits in
  `storefront_design_grants`, and the first save of Shop settings starts with it. The table now holds at most one row
  per workspace after a change. No row means Classic.
- **The change runs in this order**, in one transaction, under a lock per workspace: set the shop's design, delete the
  other grants, add the new grant (not for Classic), write the audit row. The order matters: a trigger from step 29e
  refuses to delete the grant of the design a shop still draws.
- **The lock** also covers the first save of Shop settings. Without it, a shop set up at the same moment as a change
  could start on the old template.
- **Classic writes no grant row**, because the workspace deletes (steps 31b and 41) read a row as "the team made
  something for this client" and then keep the workspace.
- **Migration `0128`** adds two functions that only `omnivo_platform` may call: `platform_set_shop_design()` changes
  the design, the row's version and its time, and nothing else; `platform_shop_designs()` lists each shop's design and
  if it is open. The console's role still can't read or write the rest of a shop's settings.

## 42.2 Routes

| Route | Who | What |
| ----- | --- | ---- |
| `GET /admin/designs` | `platform.designs.manage` | Every workspace with its template, a search, a filter, and a count per template |
| `POST /admin/workspaces/:tenantId/design` | `platform.designs.manage` | `{ design, reason }`. The same template again changes nothing and logs nothing |
| `GET /storefront/design` | `storefront.manage` | The shop's own template. The list in the answer has that one only |
| `POST /storefront/design/preview` | `storefront.manage` | The shop's own template only; any other is 403 `storefront_design_not_granted` |

Removed: `PUT /storefront/design`, `POST …/designs/grant` and `POST …/designs/revoke`.

## 42.3 The shops that are live

Checked on their public pages on 2026-12-24, before the change. Both already draw the right template, so the deploy
changes no row and nobody has to do anything after it.

| Shop | Template | Brand color | Accent color |
| ---- | -------- | ----------- | ------------ |
| Sunan Mart | Bento | `#0b3b24` | `#2bb24c` |
| nirvorshop | Classic | `#034d4f` | `#8eed07` |

After the production deploy, look at both shops once more, and open Templates in the console: Sunan Mart must say
Bento and nirvorshop Classic.

## 42.4 Checks

- **Run on the developer's machine:** the type checks, the unit tests of the changed packages, the design specs of the
  API and their neighbours (settings, appearance, domains, workspaces), the console's and the app's design e2e files,
  bundle size, OpenAPI, boundaries, and the migration on the development database.
- **Left to CI:** lint, build, and the full integration, tenant leak and e2e suites.
- **Not needed:** the Classic guard. No file of the shop changed.
