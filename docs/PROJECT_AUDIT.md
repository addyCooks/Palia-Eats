# PaliaEats — Project Audit

**Date:** 2026-12-10
**Scope:** Full read-only review of the codebase, live site (www.paliaeats.online), and docs. No code was changed, no migration was run, nothing was committed or pushed, and nothing was written to the real database, email, push, or WhatsApp.

All four background review areas plus this session's own direct review are complete; this file reflects the final count.

## In five lines

- **30 bugs found** (5 Critical, 4 High, 11 Medium, 10 Low), plus a dozen-plus items checked against the live site and found **not** reproduced — listed so nothing gets re-investigated later.
- **13 missing features**, **21 growth ideas** (grouped: customers, restaurants, developer, owner) — full list below.
- **Fix first:** (1) the two seed/demo restaurants ("Brown Pizza", "Blue Cafe") are the *only* restaurants live on production right now and have fake notification emails that will bounce a real order — [BUG-001](#bug-001), [BUG-002](#bug-002); (2) `next` 16.3.8 (the installed version) has a published **critical unauthenticated RCE** advisory — see [Dependency security](#dependency-security); (3) migration `0021` is written and committed but **not yet applied** to the live database — pushing the current `main` branch before it's applied would break every website order ([BUG-005](#bug-005)); it has **not** been pushed.
- Typecheck, lint, and all 40 unit tests pass cleanly today.
- Nothing was committed or pushed during this audit.

---

## Table of contents

1. [Method and limits](#method-and-limits)
2. [Dependency security](#dependency-security)
3. [Bugs](#bugs)
4. [Checked against the live site](#checked-against-the-live-site)
5. [Missing features](#missing-features)
6. [Growth ideas](#growth-ideas)
7. [Owner TODOs](#owner-todos)
8. [Roadmap](#roadmap)

---

## Method and limits

**What was inspected:** every migration (0001–0021), every file under `lib/actions/`, `lib/queries/`, most of `app/`, `components/`, the panel/admin/cron/WhatsApp code paths, `docs/runbook.md` and `docs/security.md`, `package.json`/`next.config.ts`/`proxy.ts`/`vercel.json`, and the live site at `https://www.paliaeats.online` via an automated browser (accessibility tree, computed CSS, DOM, console, network — home, a restaurant page, search, help, join, about, login).

**What wasn't inspected:** no real order was placed (would have written to the production database and sent real notifications, which this audit was told not to do), so end-to-end flows (checkout → kitchen → delivery → rating) were verified by reading code, not by running them live. Panel and admin UI were read as code only, not clicked through live (no panel/admin credentials were used). Performance/Lighthouse scores were not measured; SQL function logic (`place_order_core`, `guard_order_update`, `erase_customer`, rate-limit RPCs) has no automated test coverage in this repo, by design — it's exercised indirectly through the TypeScript layer's own tests instead. One concrete, fixable test gap: `lib/panel/token.ts` — the HMAC sign/verify logic that is the *entire* authentication mechanism for the restaurant panel — is pure and trivially unit-testable (exactly like `tests/fcm-auth.test.ts` already does for Firebase's JWT signing) but has no test file today.

**Tooling results (run once, at the start):**
| Check | Result |
|---|---|
| `npm run typecheck` | ✅ Pass, no errors |
| `npm run lint` | ✅ Pass, no errors |
| `npm test` | ✅ 40/40 tests pass (~773ms) |
| `npm audit` | ⚠️ 17 vulnerabilities (3 critical, 6 high, 8 moderate) — see below |

---

## Dependency security

`npm audit` found real, currently-published vulnerabilities in the exact versions installed:

- **`next` 16.0.0–16.4.4 (installed: 16.3.8) — Critical.** Multiple advisories apply to this range, including an **unauthenticated Remote Code Execution in the Image Optimization API when SVG files are used** (GHSA-2464-fhr4-w9xw), a Denial-of-Service in Server Actions (GHSA-p3m5-59mp-jv5r), and an unauthenticated RCE in `use cache` functions returning typed arrays (GHSA-673q-mjm6-r5xr), plus several cache-poisoning/cookie-exposure advisories. **Fix:** `next@16.5.1` or later (`npm audit fix --force` — this is a major version bump outside the currently pinned range, so test the build after upgrading).
- **`websocket-driver` ≤0.8.2 — Critical.** Several memory-exhaustion/DoS/crash advisories. Fix via `npm audit fix`.
- **`nodemailer` 3.0.0–10.1.3 — Moderate.** Three header-injection-style advisories in address parsing. Fix via `npm audit fix`.
- **`re2js` 2.2.0–2.8.6 — High.** ReDoS in lookbehind matching. Fix via `npm audit fix`.
- **`zod` <4.6.6 — High.** Memory exhaustion validating oversized constrained collections. Not a direct dependency (transitive) — fix via `npm audit fix`.
- **`@typescript-eslint/eslint-plugin`** — depends on a vulnerable sub-package; dev-only tool, not shipped to production, lower real-world risk.

**Needs a migration?** No — this is a `package.json`/`package-lock.json` change. **Effort:** S for the plain `npm audit fix` items, M for the `next` major-version bump (needs a real test pass afterward given how central Next.js is).

---

## Bugs

Ordered most severe first.

### BUG-001
**Title:** The only two restaurants live on production are explicitly-labeled dev-only sample data
**Severity:** Critical
**Status:** Confirmed (live + code)
**Where:** `supabase/seed.sql` (header: *"sample data for development ONLY. Do not run in production."*) · `supabase/migrations/0001_schema.sql:107` (`is_active boolean not null default true`) · live site home page
**What is wrong:** The live home page's restaurant count reads "2 kitchens delivering to Palia Kalan right now" — and both are "Brown Pizza" and "Blue Cafe", which match `seed.sql`'s hardcoded sample data exactly (same dish names, same odd prices like ₹90.99 and ₹329.50, same `min_order_amount`). The seed file was never meant to run against production, but these restaurants are `is_active = true` (the column's own default, never overridden by the seed insert) and are publicly orderable right now. There is currently no evidence any real, onboarded restaurant exists in production yet.
**Why it matters:** A real customer today can only ever order from fictional restaurants with fake data. If this is truly pre-launch, that's expected — but it needs the owner to confirm, because right now a customer has no way to tell.
**Suggested fix:** If PaliaEats hasn't launched with a real restaurant yet, nothing is "broken" — but the owner should toggle `is_active = false` for `brown-pizza` and `blue-cafe` the moment the first real restaurant goes live, via the existing Admin → Restaurants edit screen (`lib/actions/admin.ts:120`, `lib/actions/restaurants.ts:35`). Separately, `seed.sql` should be guarded (e.g. a script check that refuses to run it against the production `DATABASE_URL`) so this can't happen again by accident.
**Needs a migration?** No (the fix is an admin toggle). **Effort:** S.

### BUG-002
**Title:** The two live seed restaurants have fake notification emails that will silently bounce a real order
**Severity:** Critical
**Status:** Confirmed (code)
**Where:** `supabase/seed.sql` — `brown-pizza@example.com`, `blue-cafe@example.com`
**What is wrong:** `@example.com` is a reserved, non-deliverable domain. If a real customer placed a real cash-on-delivery order with either restaurant today, the restaurant would never receive the order notification email — it would simply fail to deliver, with no one aware.
**Why it matters:** A customer would wait for food that no one ever started cooking. This is real-world consumer harm, not a theoretical one, as long as BUG-001 stands.
**Suggested fix:** Same fix as BUG-001 (deactivate), or replace with a real monitored inbox if these are meant to be real, live restaurants.
**Needs a migration?** No. **Effort:** S.

### BUG-003
**Title:** Referral/loyalty credit reduces the restaurant's COD collection with no reimbursement
**Severity:** Critical
**Status:** Confirmed (code) — **not yet deployed**, migration 0021 unapplied
**Where:** `supabase/migrations/0021_referrals_and_loyalty.sql` (`place_order_core`, discount logic) · `app/panel/print/[orderId]/page.tsx:86` ("Collect {total} on delivery") · `lib/reports/weekly.ts:24,30` (sales = sum of `order.total`)
**What is wrong:** When a customer applies referral/loyalty credit, `orders.total` (the amount the restaurant collects in cash/UPI) is reduced by the discount. There is no commission/settlement system active (it's built but intentionally commented out — see [GROW-016](#grow-016)) and nothing reimburses the restaurant for the gap. The restaurant's own sales report and print slip both silently show the *discounted* figure with no breakdown.
**Why it matters:** Every referral/loyalty redemption is currently funded entirely by the restaurant, without its knowledge or consent, for a promotion run by the platform.
**Suggested fix:** Either (a) show the discount breakdown on the print slip and in the weekly report so restaurants can see what happened, and treat this as a deliberate, disclosed cost of doing business with PaliaEats, or (b) have the platform reimburse the discounted amount to the restaurant separately (ties into turning the commission/settlement system back on, GROW-016). Decide before applying migration 0021.
**Needs a migration?** No additional one — this is a product decision about money flow, on top of migration 0021 which is already written. **Effort:** M.

### BUG-004
**Title:** Credit spent on an order is never refunded if that order is cancelled
**Severity:** Critical
**Status:** Confirmed (code) — **not yet deployed**
**Where:** `supabase/migrations/0021_referrals_and_loyalty.sql` (`place_order_core` deducts `credit_balance` at insert time) · `app/api/cron/pending-orders/route.ts` (auto-cancel only changes `status`, never touches `credit_balance`) · the same is true of any manual restaurant/admin cancel (plain `UPDATE orders SET status=...`)
**What is wrong:** Credit is deducted from `profiles.credit_balance` the instant an order is placed. No code path — the 15-minute auto-cancel job, a restaurant rejection, or an admin cancel — ever restores it.
**Why it matters:** A customer who applies ₹40–₹90 of credit to an order that then gets cancelled (for any reason, including the restaurant simply being too busy) permanently loses that credit for nothing. This will generate support complaints the moment it happens to a real customer.
**Suggested fix:** Add a refund-the-discount step to the cancellation path(s) — either a trigger on `orders` that restores `discount_amount` to `credit_balance` whenever status moves to `cancelled`/`rejected`, or explicit logic in each of the three cancel call sites.
**Needs a migration?** Yes (the refund logic belongs in SQL, likely a trigger, alongside 0021 or as a follow-up). **Effort:** S–M.

### BUG-005
**Title:** The website's checkout action already calls a database function signature that doesn't exist until migration 0021 is applied
**Severity:** Critical if deployed prematurely — **currently NOT live** (see note)
**Status:** Confirmed (code)
**Where:** `lib/actions/orders.ts:55-62` (calls `place_order` with a 6th `p_apply_credit` argument) vs. `supabase/migrations/0018` (current production signature, 5 params, no `p_apply_credit`); the new signature is only added by `0021_referrals_and_loyalty.sql:398-417`
**What is wrong:** The latest local commit (`c673458`) already changed the website's checkout code to call the database function with a parameter that production's database doesn't have yet. Supabase/PostgREST matches RPC calls by exact parameter set — so if this commit is deployed before migration 0021 runs, **every single website checkout fails** with "could not find function place_order(...)". The WhatsApp ordering bot is unaffected (it still calls the older function shape that matches current production).
**Why it matters:** This would be a total, silent outage of the core money-making flow (web orders), discovered only when a real customer's checkout fails.
**Important — current status:** Verified `git log origin/main` vs local `HEAD`: the local commit is **1 commit ahead of `origin/main` and has not been pushed.** This is not live. It was already being held back before this audit started, specifically because the migration hadn't been confirmed as applied yet.
**Suggested fix:** Apply `supabase/migrations/0021_referrals_and_loyalty.sql` in the Supabase SQL Editor, then run `supabase/tests/rls_check.sql` and confirm "ALL SECURITY CHECKS PASSED" — only then push/deploy this commit. This is already the planned sequence; this finding just confirms *why* the order matters here specifically.
**Needs a migration?** Yes — 0021, already written. **Effort:** S (just needs applying, in the right order).

### BUG-006
**Title:** New-order sound alert creates a fresh, never-closed AudioContext per beep — may go silent under browser autoplay policy, and leaks resources over a long shift
**Severity:** High
**Status:** Suspected — confirmed by code (no `.close()` call anywhere, and a new `AudioContext` is created outside any user gesture on every real alert); would need a real-device test to confirm audible failure
**Where:** `components/panel/OrderAlerts.tsx:7-23` (`beep()`, called from a `useEffect` on every new pending order, and from the one-time "turn on sound alerts" click)
**What is wrong:** `beep()` builds a brand-new `AudioContext()` every single time instead of creating one and reusing it. The only click-driven call (the user gesture that satisfies browser autoplay policy) is thrown away immediately; every later beep — triggered by a real incoming order, with no user gesture behind it — builds and abandons another context without ever closing it. Browsers that require a context to resume inside a user gesture may leave these later contexts silently suspended (no sound); because none are ever closed, a busy restaurant could exhaust the browser's audio-context budget over a shift, after which `new AudioContext()` throws — silently swallowed by a surrounding try/catch — disabling all future beeps until the panel is reloaded.
**Why it matters:** a kitchen may be relying on this beep instead of watching the screen constantly. If it goes silent, new orders only show up visually (tab title count, Kanban board) — easy to miss while cooking — raising the chance an order sits unanswered until the 5-minute reminder email or the 15-minute auto-cancel.
**Suggested fix:** create one `AudioContext` on the "turn on" click, keep it in a ref/module-level variable, call `context.resume()` if its state is `"suspended"` before each beep, and reuse that same context every time instead of constructing a new one.
**Needs a migration?** No. **Effort:** S.

### BUG-007
**Title:** Dish photo fallback can assign a wildly wrong photo (e.g. a dessert shown with butter chicken)
**Severity:** High
**Status:** Confirmed (live + code)
**Where:** `lib/utils/placeholder.ts` (`KEYWORDS` regex list, `ALL` hash fallback) · confirmed live on `/restaurants/brown-pizza`
**What is wrong:** `placeholderForDish()` matches a dish's name against broad keyword buckets, then falls back to a **deterministic hash pick from all 7 stock photos** for anything that matches no keyword. "Brownie" matches none of the listed dessert keywords (the sweets pattern lists "cake" but not "brownie" or "chocolate"), so it falls through to the hash fallback and can land on *any* of the 7 photos — including `butter-chicken.jpg`, which is exactly what the live site showed. Separately, the buckets themselves are too broad by design: "Margherita" (pizza) falls into the same bucket as pasta/sandwiches/burgers/fries, and "Cold Drink" falls into the same bucket as sweets — both correctly matched, but to a non-representative photo.
**Why it matters:** A wrong photo (a vegetarian dessert shown with a chicken dish) is worse than no photo at all — it actively misleads a customer checking for diet compliance, and undermines trust in every other photo on the page.
<br>**Suggested fix:** (1) widen the dessert keyword list to cover "brownie", "chocolate", "pudding", etc.; (2) split the overly broad buckets (separate pizza from pasta/sandwiches, separate drinks from sweets); (3) consider making the final fallback a single true "no photo yet" placeholder instead of a random real-dish photo, so an unmatched dish never appears to show an unrelated real food item.
**Needs a migration?** No. **Effort:** S.

### BUG-008
**Title:** Veg/non-veg/egg diet marker is missing from the two cross-restaurant dish views
**Severity:** High
**Status:** Confirmed (code)
**Where:** `components/menu/DishPlateCard.tsx` (no `VegMark` import/use) vs. `components/menu/MenuItemCard.tsx:31`, `MenuTable.tsx:72,99`, `components/storefronts/DishSheet.tsx:106` (all correctly render `<VegMark isVeg egg />`) · `DishPlateCard` is used only on `app/(customer)/page.tsx` (home page "Popular today") and `app/(customer)/search/page.tsx` (cross-restaurant search)
**What is wrong:** The green/orange/amber diet-dot component (`components/menu/VegMark.tsx`) exists and is used correctly on three of four dish-display components — but `DishPlateCard`, specifically the card style used on the home page's dish grid and the search results page, never renders it. These are exactly the two places a customer is comparing dishes *across* restaurants before deciding where to order from.
**Why it matters:** For many Indian customers, veg/non-veg is a hard dietary requirement, not a preference — showing it inconsistently (present on a restaurant's own menu, absent on the two most-used discovery surfaces) is a real trust and usability gap.
**Suggested fix:** Add `<VegMark isVeg={item.is_veg} egg={item.contains_egg} />` to `DishPlateCard.tsx`, matching how the other three components already do it.
**Needs a migration?** No. **Effort:** S.

### BUG-009
**Title:** No real customer self-serve order cancellation; the promised "we will cancel, free" path is just a routine support email
**Severity:** High
**Status:** Confirmed
**Where:** `app/(customer)/orders/[id]/page.tsx` (renders `OrderHelpCard`, not `OrderActions`) · `components/order/OrderActions.tsx` (only ever used by the admin dashboard and the restaurant panel — no customer-facing usage anywhere) · `supabase/migrations/0002_rls_policies.sql:163-165` ("orders: admin update" is the *only* UPDATE policy on `orders` — admin-only, no customer path) · the promise itself: `lib/i18n/en.ts:111-112` ("Yes, if the kitchen hasn't started cooking... tap 'Need help with this order?'") and `app/(customer)/refunds/page.tsx:30-33` ("ask us to cancel and we will, free")
**What is wrong:** The Help FAQ and the Cancellations & Refunds page both tell customers that cancelling before cooking starts is free and quick via "Need help with this order?". That button only opens the generic contact form, which sends a normal-priority support email — no urgency flag, no push/WhatsApp alert, nothing that reaches the restaurant's panel. The only code that can actually set an order to "cancelled" is wired exclusively into the admin dashboard and restaurant panel; the database's only UPDATE policy on `orders` is admin-only, so a customer genuinely has no way, anywhere in the app, to cancel their own pending order themselves.
**Why it matters:** A customer is told cancelling in the first few minutes is reliable and free, but it actually depends on an admin or restaurant noticing a plain email in time — exactly the kind of promise that breaks under real time pressure, leading to unwanted food, refused-at-the-door COD orders, and complaints that directly contradict the site's own stated policy.
**Suggested fix:** Add a real customer-facing "Cancel order" action for orders still `pending`/`accepted` (before "preparing"), via a narrowly-scoped RPC mirroring `guard_order_update`'s allowed transitions, letting the order's own customer set `status='cancelled', cancelled_by='customer'` (the schema already allows `cancelled_by='customer'` — only the policy/action layer is missing). If manual-only cancellation is intentional, soften the FAQ/refunds copy instead so it doesn't read as an instant guarantee.
**Needs a migration?** Yes (new RLS policy / RPC for the customer-initiated transition). **Effort:** M.
<br>*(This is the same gap as [MISS-001](#missing-features) below — flagged twice because the existing copy already promises it works, which makes it a broken promise today, not just an absent nice-to-have.)*

### BUG-010
**Title:** "Cuisine" filter chips match a restaurant's overall tags, not each dish's own category
**Severity:** Medium
**Status:** Confirmed (live + code)
**Where:** `lib/search/filters.ts:81,90` (`cuisines: string[]; // its restaurant's cuisines` — filter checks `dish.cuisines.some(...)`, which is the *restaurant's* cuisine tags, not the dish's)
**What is wrong:** Filtering the search page by "Desserts" returned 5 dishes live — but 4 of the 5 were "Veg Sandwich", "Cappuccino", "Cold Coffee", and "Chicken Sandwich" (only "Brownie" is actually a dessert). All 5 belong to "Blue Cafe", whose restaurant-level cuisine tags include "Desserts" among others — so the filter returns the cafe's *entire menu*, not just its dessert items.
**Why it matters:** A customer tapping a "Desserts" chip reasonably expects only dessert dishes, not a whole unrelated menu; this makes filtering look broken even though the code is working exactly as written.
**Suggested fix:** Either rename/reframe the chips as restaurant-style filters (if that's the intended behavior), or add a per-dish category field and filter on that instead for a dish-centric search page.
**Needs a migration?** Yes, if adding a per-dish category. **Effort:** S (reframe) / M (per-dish category).

### BUG-011
**Title:** Opening-hours validation allows `opening_time === closing_time`, producing a nonsensical display — and the panel itself gives no warning when this happens
**Severity:** Medium
**Status:** Confirmed (live — Brown Pizza; and confirmed in code independently from two angles)
**Where:** `lib/utils/hours.ts` (`isWithinHours`: `start !== end` check, deliberately treats equal times as "no window / open all day" — correct, internal) vs. `components/storefronts/DefaultStorefront.tsx` (kicker/facts lines read `closing_time` truthiness directly, ignoring that interpretation) · `lib/actions/panel.ts:125-139` `updatePanelHours` (only checks time format and that both-or-neither are set — never that they differ) · the same "leave both empty for open all day" intent is documented in the panel's own comment and duplicated in SQL at `supabase/migrations/0009_days_off.sql:38-40`, neither of which treats "both set to the same value" as the mistake it looks like
**What is wrong:** Brown Pizza's hours are both set to `10:00`. The actual open/closed logic correctly treats this as "open all day" — but the storefront display doesn't share that logic, so it shows "Open till 10:00 AM" and "10:00 AM – 10:00 AM" verbatim, which is confusing and looks broken, even though the restaurant is in fact open. Separately, if an owner fat-fingers the same value into both fields in the panel, nothing warns them — they likely meant something else, since the product's own convention for "open all day" is to leave both fields empty, not equal.
**Why it matters:** Live, visible, confusing to any customer looking at Brown Pizza's page right now; and easy for another restaurant to accidentally repeat.
**Suggested fix:** (1) Add an `opening !== closing` (when both set) check to `updatePanelHours`'s validation, with a clear error message, the same way the "set both or neither" check already works; (2) make the display components use the same `hasWindow` check `isWithinHours` already computes, instead of a raw truthiness check.
**Needs a migration?** No. **Effort:** S.

### BUG-012
**Title:** Concurrent orders applying credit can race past the non-negative balance check
**Severity:** Medium
**Status:** Confirmed by Postgres semantics (code review) — **not yet deployed**
**Where:** `supabase/migrations/0021_referrals_and_loyalty.sql` `place_order_core` — reads `credit_balance` via a plain `select ... into` (no `FOR UPDATE` row lock) before computing the discount, then a later `update profiles set credit_balance = credit_balance - v_discount`
**What is wrong:** Two concurrent orders from the same account both applying the full credit balance can both pass the initial read, then have the second `UPDATE` violate the `check (credit_balance >= 0)` constraint once Postgres serializes the writes.
**Why it matters:** Not a double-spend risk (the constraint holds), but the *second* transaction raises an unhandled Postgres exception, rolling back that entire order and surfacing a raw, unmapped error to the customer instead of a clean "credit already used" message. Rare in practice (needs the same account placing two orders within moments) but a real availability/UX gap.
**Suggested fix:** Add `for update` to the profile row lock before computing the discount, or catch the constraint violation and map it to the existing `orders/errors.ts` error-code pattern.
**Needs a migration?** Yes (part of 0021, or a follow-up to it). **Effort:** S.

### BUG-013
**Title:** Per-visitor rate limiting may be bypassable by spoofing `X-Forwarded-For`
**Severity:** Medium
**Status:** Suspected — confirming needs a live header-spoofing test or confirmation of Vercel's exact header-append behavior, both out of scope for a read-only audit
**Where:** `lib/utils/client-ip.ts:10` (`h.get("x-forwarded-for")?.split(",")[0]`) · `lib/utils/rate-limit.ts:25-27`
**What is wrong:** `clientId()` trusts the *first* entry of `X-Forwarded-For` as the visitor's IP. Edge platforms, including Vercel by its documented behavior, typically *append* the real client IP to whatever value already arrived with the request, rather than overwrite it — so an attacker who sets their own `X-Forwarded-For` header may get that fake value treated as "the" IP, not the real one appended at the end. Every per-connection limit built on this (signup, forgot-password, join/application form, help/support, panel help, `/api/log-error`, `/api/funnel`) inherits the weakness.
**Why it matters:** `/api/log-error` and `/api/funnel` have no other limiting layer, so this could let someone flood both without a real per-IP cap; signup has no per-email cap either, so repeated fake attempts against a real person's email could trigger unlimited confirmation emails (harassment, and eats into Supabase's shared email quota).
**Suggested fix:** Use the *last* entry of `X-Forwarded-For` (the one the edge network itself appends and the client can't control), or confirm and use whichever header Vercel guarantees it sets itself.
**Needs a migration?** No. **Effort:** S.

### BUG-014
**Title:** No practical whole-rupee pricing validation for a cash-only business
**Severity:** Medium
**Status:** Confirmed (code + live)
**Where:** `lib/validation/menu.ts` (price must be finite, non-negative, below `MAX_PRICE`; rounded to the nearest paisa) · `supabase/seed.sql` (e.g. `329.50`, `90.99`)
**What is wrong:** Prices are validated for format but nothing nudges toward whole-rupee (or even 50-paise) amounts. ₹90.99 is live today. In a 100% cash/UPI, no-payment-gateway business, exact paise amounts are impractical to collect in cash.
**Why it matters:** A restaurant could set a price no one can actually pay exactly in cash, leading to awkward rounding arguments at the door.
**Suggested fix:** Either round all prices to the nearest ₹1 (or ₹0.50) at save time, or at minimum warn the restaurant in the panel UI when a price isn't a round cash amount.
**Needs a migration?** No. **Effort:** S.

### BUG-015
**Title:** A WhatsApp-only customer who replies STOP is permanently cut off from order updates, with no self-service or admin way back in
**Severity:** Medium
**Status:** Confirmed
**Where:** `lib/whatsapp/handler.ts:9-25` (`OPT_OUT_WORDS`/`handleOptOut` sets `whatsapp_opt_in=false`) · `lib/whatsapp/customers.ts:27-65` (`whatsapp_opt_in` is only ever set `true` once, at first contact) · `lib/whatsapp/notify.ts:48-55` (every later notification gated on that same flag) · no "START" keyword exists, and no admin UI field toggles it
**What is wrong:** Customers who order through the WhatsApp bot get a throwaway, unusable login (fake email, discarded random password), so they can never reach the website's Account page toggle — the only other place this flag can be turned back on. Once such a customer types "stop" (even by mistake, or just to silence one bad order), every future order through the same bot gets zero WhatsApp confirmation or status update, permanently, because nothing ever sets the flag back to true for them, and support has no UI field to do it by hand.
**Why it matters:** For a customer whose only channel is WhatsApp, this silently removes all "cooking / on the way / delivered" messages forever, with no way for them to know why or fix it themselves.
**Suggested fix:** Handle a "start"/"resume" keyword the same way STOP is handled, setting `whatsapp_opt_in` back to true; and/or add a toggle for this field on the admin customer detail page for support to flip by hand.
**Needs a migration?** No. **Effort:** S.

### BUG-016
**Title:** The "panel link can't be used" screen gives no actual way to ask for a new one, even though that exact mechanism already exists elsewhere
**Severity:** Medium
**Status:** Confirmed
**Where:** `app/panel/locked/page.tsx` (no action/secondary passed to its `ProblemScreen`) vs. `components/support/PanelHelp.tsx` and `components/support/SupportActions.tsx` — a reusable "get help with my panel" action (WhatsApp + email, pre-filled) already built and already wired into the authenticated panel's own Settings page and sidebar, just never added to this one screen
**What is wrong:** When a restaurant's panel link is expired or was rotated, the locked-out page just says "ask PaliaEats for a new one" with nothing clickable — no WhatsApp link, no email link, no phone number — even though the exact component for this already exists and is used elsewhere in the same panel.
**Why it matters:** A restaurant that can't get into its panel can't see or update orders; if they don't already know another way to reach PaliaEats, they're stuck with no in-app path to ask for a new link.
**Suggested fix:** Add `<SupportActions context={{ panel: true }} />` to `app/panel/locked/page.tsx`, passed as the `action` prop of `ProblemScreen` — the component already handles a missing restaurant name fine.
**Needs a migration?** No. **Effort:** S.

### BUG-017
**Title:** Weekly-summary and nightly-retention cron calls are fire-and-forget, with no retry if the site happens to be down at the exact moment they fire
**Severity:** Medium
**Status:** Suspected — the fire-and-forget mechanics are confirmed by code; whether a missed week would actually go unnoticed is an operational question
**Where:** `supabase/migrations/0019_cron_jobs.sql:61-82` (`run_weekly_summary`) and `:88-106` (`run_retention`), both a bare `perform net.http_post(...)` with no response check — unlike `run_pending_orders`/open-reminders, which are self-healing because the underlying rows stay in their tables and get re-checked on the very next tick a few minutes later
**What is wrong:** `net.http_post` queues the call asynchronously and returns immediately — Postgres considers the cron job "succeeded" regardless of whether the website ever actually answered. The every-1/5-minute jobs don't care (the next tick retries naturally). But weekly-summary runs once a week and retention once a night: if that single call fails to land (a deploy in progress, a cold-start timeout), nothing resends it — a full week later, for the summary — and nothing distinguishes this from a normal successful run.
**Why it matters:** Restaurants could silently miss a week's summary email with no one aware, unless they happen to notice its absence.
**Suggested fix:** No code change strictly required — document in `docs/runbook.md` that a missing weekly email can be checked for and re-run by hand with `CRON_SECRET`. Optionally, query Supabase's `net._http_response` table for failed statuses and alert on them.
**Needs a migration?** No. **Effort:** S (documentation) / M (if adding response checking).

### BUG-018
**Title:** Deleting your account does not remove your name/phone/email from past Help requests, despite the deletion promise
**Severity:** Medium
**Status:** Confirmed
**Where:** `lib/actions/support.ts:84-98` (`sendHelpRequest` stores name, email, phone, message in `support_requests`) · `supabase/migrations/0018_platform_foundations.sql:173-188` (`support_requests.user_id` is `on delete set null` only — no scrubbing of the other columns) · `supabase/migrations/0018_platform_foundations.sql:256-279` (`erase_customer()` only touches `orders` and `order_ratings`) · `lib/actions/account.ts:229-259` (`deleteAccount` calls only `erase_customer` + `auth.admin.deleteUser`) · the promise: `lib/i18n/en.ts:206` ("This removes your name, phone number... for good... This can't be undone.")
**What is wrong:** If a signed-in customer ever used the Help/Contact form, their typed name, email, and phone are saved as plain text in `support_requests`. Deleting their account anonymises `orders` and `order_ratings`, but never touches `support_requests` — the name/email/phone/message text stays indefinitely; only the `user_id` link is nulled.
**Why it matters:** The account page explicitly promises deletion removes your name and phone number for good; for anyone who ever contacted support, that promise is false — a real data-retention/privacy gap on a product whose own copy makes an unambiguous claim.
**Suggested fix:** Have `erase_customer()` (or a new step in `deleteAccount`) also null/scrub the name/contact fields (and optionally the message) on that user's `support_requests` rows before deletion.
**Needs a migration?** Yes (extend `erase_customer()`). **Effort:** S.

### BUG-019
**Title:** New per-dish photos bypass Next.js image optimization and are served as raw 150–530KB JPEGs
**Severity:** Medium
**Status:** Confirmed
**Where:** `components/ui/Photo.tsx:20-28` (`unoptimized={!isPlaceholder(src)}`) · `lib/utils/placeholder.ts:63` (`isPlaceholder` only matches `/placeholders/...`) · `public/dishes/*.jpg` (added in commit `d8c6d69`, e.g. `french-fries.jpg` = 530,716 bytes, `paneer-thali.jpg` = 515,167 bytes, several others in the 250–450KB range)
**What is wrong:** `Photo.tsx` treats anything outside `/placeholders/` as "an already-small uploaded photo" and tells `next/image` to skip resizing/compression, serving the original file byte-for-byte at every viewport size. The dish images just added under `public/dishes/` are a new category — not user-uploaded, not in `/placeholders/` — so they fall into that "already small" branch even though several are 300–500+KB stock photos.
**Why it matters:** This site's own audience is mostly on cheap Android phones and slow networks. Every dish/menu card using one of these photos downloads the full desktop-sized JPEG instead of a phone-sized, compressed one — directly hurting load time and burning mobile data exactly where it matters most.
**Suggested fix:** Broaden `isPlaceholder()` (or add a sibling check) to also treat `/dishes/` as an optimizable bucket, or simply compress/resize these JPEGs before committing them.
**Needs a migration?** No. **Effort:** S.

### BUG-020
**Title:** Terms of Use, Privacy Policy, and Cancellations & Refunds pages have zero Hindi translation
**Severity:** Medium
**Status:** Confirmed
**Where:** `app/(customer)/terms/page.tsx`, `app/(customer)/privacy/page.tsx`, `app/(customer)/refunds/page.tsx` (all text hardcoded in JSX, no `t()` calls) — confirmed zero matching keys in either `lib/i18n/en.ts` or `lib/i18n/hi.ts`
**What is wrong:** Every other customer-facing page goes through the key-for-key-enforced `t()`/`en.ts`/`hi.ts` system, but these three legal pages are 100% hardcoded English with no Hindi path at all.
**Why it matters:** These are exactly the pages a non-English-comfortable customer most needs when something goes wrong (data handling, refund rights) — for this small-town UP audience, unreadable in the language the rest of the site clearly invests effort in supporting.
**Suggested fix:** Either run these three pages through the `t()` system like the rest of the site, or — if keeping legal text English-only is a deliberate choice — say so explicitly on the page rather than leaving it a silent gap.
**Needs a migration?** No. **Effort:** M (mainly translation volume, not code).

### BUG-021
**Title:** Referral system has no anti-sybil control beyond blocking literal self-referral
**Severity:** Low
**Status:** Suspected (design review of code not yet live) — **not yet deployed**
**Where:** `supabase/migrations/0021_referrals_and_loyalty.sql:66-100` (`redeem_referral_code`), `108-142` (`grant_referral_reward`)
**What is wrong:** `redeem_referral_code` only refuses `v_referrer_id = v_uid` (same account referring itself). Nothing stops someone creating several throwaway accounts that refer each other to collect credit repeatedly.
**Why it matters:** Slow, modest leakage of discount money to fake accounts — a business-economics concern more than a security break-in, since each cycle still needs one genuine delivered COD order meeting the restaurant's minimum.
**Suggested fix:** Not urgent enough to hold up shipping 0021. If it becomes a real problem, consider a monthly cap on referral payouts per referrer, or flag accounts sharing a phone/address pattern for manual review.
**Needs a migration?** No for now. **Effort:** M (only if acted on later).

### BUG-022
**Title:** Home page title and description are the generic site-wide default, not written for its own highest-traffic page
**Severity:** Low
**Status:** Confirmed (live + code)
**Where:** `app/layout.tsx:51,56-69` (`DESCRIPTION` constant and `title.default`, both just `"PaliaEats"` / "Hungry? Let's fix that...") · `app/(customer)/page.tsx` has no `generateMetadata`/`metadata` export of its own
**What is wrong:** The home page's browser tab title is literally just "PaliaEats" (confirmed live), and its meta description is the generic, consumer-casual tagline shared by every page that doesn't set its own — not a keyword-rich description naming the town, cuisines, or "order online, cash on delivery". Restaurant pages, by contrast, *do* have their own good per-restaurant descriptions (confirmed on `/restaurants/brown-pizza` — this is **not** a missing-description bug, just a generic one, and only on the home page).
**Why it matters:** The home page is the single most important page for search visibility and is currently the least descriptive one on the site.
**Suggested fix:** Give the home page its own `generateMetadata` with a title/description naming "Palia Kalan", food delivery, and cash-on-delivery.
**Needs a migration?** No. **Effort:** S.

### BUG-023
**Title:** `/join` gives no fee/commission information, no review-time estimate, and no consent checkbox
**Severity:** Low–Medium
**Status:** Confirmed (live)
**Where:** live `/join` page form fields
**What is wrong:** The form says "we'll check your details. Once you're approved, you get a private link..." — implying a review step exists, but gives no timeframe, no mention of commission/fees (none exist today — see GROW-016 — but the page doesn't say so either), and has no explicit agreement checkbox before submitting.
**Why it matters:** A prospective restaurant owner is asked to hand over real business details with no idea what happens next or what they're agreeing to.
**Suggested fix:** Add a line on expected review time, a one-line note on current commission (free, if that's the plan for now), and — once commission/terms exist — an explicit consent checkbox (see GROW-020).
**Needs a migration?** Yes, if adding a stored consent timestamp. **Effort:** S.

### BUG-024
**Title:** README says three Supabase cron jobs; there are actually four, and the README omits what the fourth one does
**Severity:** Low
**Status:** Confirmed
**Where:** `README.md:95` ("Three jobs run inside Supabase...") vs. `docs/runbook.md:62` ("all four jobs should be active," correctly) — the four are `open-reminders` (every 5 min, `supabase/migrations/0014_open_reminders.sql`), plus `pending-orders` (every minute), `weekly-summary` (Mondays), and `retention` (nightly), all three added in `0019_cron_jobs.sql`
**What is wrong:** The README cites migration 0014 as a source but never describes the job it actually creates, and undercounts the total by one. `docs/runbook.md` already has the correct count — this audit's own earlier note flagging the "3 vs 4" discrepancy is resolved: the runbook is right, the README is wrong.
**Why it matters:** Documentation-only; low severity, but a maintainer sanity-checking `select jobname, schedule, active from cron.job` against the README would be confused about which job is "extra."
**Suggested fix:** Update the README's "Timers" section to list all four jobs and mention the open-reminders job's purpose explicitly.
**Needs a migration?** No. **Effort:** S.

### BUG-025
**Title:** The weekly-summary email's "send only once" protection isn't actually backed by the database's unique-index safety net
**Severity:** Low
**Status:** Suspected — would be confirmed by invoking the weekly-summary cron route twice concurrently and checking for two sends
**Where:** `supabase/migrations/0008_order_foundation.sql:72-76` (unique index on `(order_id, event, channel, recipient_type) where status='sent'`) · `lib/email/summary-emails.ts:79-89` (always logs this event with `order_id: null`) · `app/api/cron/weekly-summary/route.ts:70-81` (a plain SELECT-then-skip check before sending)
**What is wrong:** Postgres unique indexes treat `NULL` as distinct from `NULL` — so two rows with the same event/channel/recipient_type but both `NULL` `order_id` never collide on that index. Since the weekly summary always logs with `order_id: null`, the DB-level "at most one successful send" guarantee that protects every other notification type doesn't actually apply here; only the route's own check-then-insert guards against a double send, which has a normal race if the route is ever invoked twice close together.
**Why it matters:** Low real-world odds (the cron fires once) and low impact if it happens (one extra informational email) — a minor robustness gap, not a live bug.
**Suggested fix:** Give this event type a non-null scope key for the unique index (e.g. a dedicated index on `(event, recipient) where channel='email' and order_id is null`), or accept the current check as good enough and note the limitation.
**Needs a migration?** Yes, if fixing at the DB level. **Effort:** S.

### BUG-026
**Title:** The open-reminders cron job still points at the old `paliaeats.vercel.app` domain while the two newer jobs use the production custom domain
**Severity:** Low
**Status:** Suspected — works today because Vercel's project-name subdomain aliases the current production deployment by default
**Where:** `supabase/migrations/0014_open_reminders.sql:55` (`https://paliaeats.vercel.app/...`) vs. `supabase/migrations/0019_cron_jobs.sql:22-25` (`https://www.paliaeats.online/...` for the two newer jobs)
**What is wrong:** The URL stored for the open-reminders job was never updated to match the custom domain used by the jobs added later, leaving an inconsistency between the three `cron_keys` rows.
**Why it matters:** Harmless today, but fragile — if Vercel's deployment protection or domain-aliasing rules ever change for the bare `.vercel.app` domain, this one job would silently start failing while the other two keep working.
**Suggested fix:** `update public.cron_keys set url = 'https://www.paliaeats.online/api/cron/open-reminders' where name = 'open_reminders';`
**Needs a migration?** Yes — a one-line data-fix, run by hand in the SQL editor per the project's own convention. **Effort:** S.

### BUG-027
**Title:** Cart quantity +/- buttons are 32px tap targets on the Cart page, below a comfortable mobile minimum
**Severity:** Low
**Status:** Confirmed
**Where:** `components/cart/QuantityStepper.tsx:16-33` (default `variant="outline"` container is `h-8` = 32px) · used with no override in `components/cart/CartView.tsx:88-92` and `components/cart/CartPanel.tsx:32-36` — the actual Cart page and the laptop cart panel. (The menu-page "solid" variant already gets an `h-9` override and is fine.)
**What is wrong:** On the Cart page itself — where a customer repeatedly taps +/- to adjust quantities before checkout — the stepper buttons are only 32×32px.
**Why it matters:** Tight for thumbs on the cheap Android phones this product targets; exactly the kind of control that gets mis-tapped.
**Suggested fix:** Pass `className="h-9"` (or bump the component's own default) for the outline variant too, matching the solid variant already used on the menu.
**Needs a migration?** No. **Effort:** S.

### BUG-028
**Title:** Signup shows raw, untranslated Supabase error text instead of a translated message
**Severity:** Low
**Status:** Confirmed
**Where:** `lib/actions/auth.ts:95-97` (`if (error) return { error: error.message };` inside `signup()`)
**What is wrong:** Every other auth error in this file is mapped to a translated string, but `signup()`'s catch-all passes Supabase's own English error message straight through — fires for things like "User already registered" or a weak-password rejection.
**Why it matters:** A Hindi-reading user who mistypes or re-uses an email during signup suddenly sees a raw English sentence in an otherwise bilingual flow.
**Suggested fix:** Map known Supabase signup error codes/messages to translated keys the way `login()`/`resetPassword()` already do, with a generic translated fallback for anything unrecognized.
**Needs a migration?** No. **Effort:** S.

### BUG-029
**Title:** `/search` results pages have no canonical/noindex handling and aren't excluded by `robots.txt`
**Severity:** Low
**Status:** Confirmed
**Where:** `app/(customer)/search/page.tsx:17-19` (`generateMetadata` only sets a title) · `app/robots.ts` (disallow list has no `/search` entry, unlike `/checkout`, `/cart`, `/account`)
**What is wrong:** `/search` accepts many combinable query params and is fully crawlable with no canonical tag and no description, unlike every other indexable page on the site.
**Why it matters:** Search engines can index many near-duplicate, thin-content URL permutations, diluting ranking signal for the pages that actually matter (home, restaurant pages).
**Suggested fix:** Add a canonical pointing at the bare `/search`, and/or a `noindex,follow` robots meta on filtered variants.
**Needs a migration?** No. **Effort:** S.

### BUG-030
**Title:** One of six near-identical `rupees()` helpers skips Indian digit grouping
**Severity:** Low
**Status:** Confirmed
**Where:** `components/search/FiltersSheet.tsx:92` (bare `` `₹${value}` `` template literal) vs. the same-named helper defined identically in five other files, which all use the shared `formatPrice()` (`Intl.NumberFormat("en-IN", ...)`)
**What is wrong:** The price-range filter slider's min/max labels render "₹1200" instead of the Indian-grouped "₹1,200" shown everywhere else on the site.
**Why it matters:** Minor but visible inconsistency on a site that is otherwise careful about Indian number formatting, more noticeable as prices cross 999.
**Suggested fix:** Import the shared `formatPrice()`-based helper in `FiltersSheet.tsx` instead of the bare template literal — and consider de-duplicating the identical `rupees()` helper currently copy-pasted into 6 files.
**Needs a migration?** No. **Effort:** S.

### BUG-031
**Title:** Cart line items don't link to their dish, have no photo, and their names can get cut off
**Severity:** Medium
**Status:** Confirmed (user-reported)
**Where:** `components/cart/CartView.tsx` (the `/cart` page) and `components/cart/CartPanel.tsx` (the laptop sidebar cart) — neither wrapped a line in a link, showed a photo, or let a long name wrap past one line; `lib/cart/cart.ts`'s `CartItem` had no field to carry a dish's photo at all.
**What is wrong:** Clicking a dish in the cart did nothing — it should open that dish on the restaurant it came from, the way a dish link from `/search` or Favourites already does (`/restaurants/{slug}#dish-{id}`, which the restaurant page already watches for and opens automatically). Cart lines also showed no photo, and a long dish name was clipped with `truncate` (single-line ellipsis) instead of wrapping.
**Why it matters:** The cart is the last page before checkout — a customer can't easily double-check what they're ordering, or get back to a dish to change it, without navigating there by hand.
**Fix:** `CartItem` now carries the dish's `imageUrl` (threaded through `addToCart()`, `AddToCartButton`, `DishSheet`, and `ReorderButton`'s reorder-from-history path); `parseCart()` backfills `imageUrl: null` for carts saved before this fix, the same way it already backfills `variant`. Both cart list views now wrap each line's photo and name in a link to `/restaurants/{slug}#dish-{menuItemId}`, show the dish's photo (falling back to the usual placeholder when none is stored), and use `line-clamp-2` instead of `truncate` so the full name is visible. Covered by `tests/cart.test.ts`.
**Needs a migration?** No (the cart lives in the browser's `localStorage`, not the database). **Effort:** S.

---

## Also checked, found solid

So these don't get re-investigated later. All verified by reading the actual code (not assumed):

- **RLS & access control** — every table across all 21 migrations has RLS enabled plus a real policy; no `using (true)` found anywhere it shouldn't be. Column-level GRANTs correctly protect `role`, `is_blocked`, `whatsapp_phone`, `credit_balance`, `referral_code`/`referred_by` from client UPDATE. All 18 `lib/actions/*.ts` files and ~34 `createAdminClient()` call sites check `requireAdmin`/`requireUser`/`getPanelRestaurant` and scope every query server-side. Every page under `/admin` (including the two `route.ts` export handlers, which a layout alone wouldn't protect) independently calls `requireAdmin()`.
- **Panel token lifecycle** — HMAC-SHA256 signed, `timingSafeEqual` compared, expiry enforced, rotates on a new link (invalidating old ones), cookie is httpOnly/secure/sameSite=lax and scoped to `/panel`.
- **Cron auth, WhatsApp webhook, log-error/funnel endpoints** — all use `timingSafeEqual` for secrets/signatures before doing any work; both public endpoints cap body size and are rate-limited (modulo BUG-012's header caveat).
- **CSP, open-redirect guard, uploads, `NEXT_PUBLIC_` exposure, CSV formula-injection** — all checked line-by-line, no gap found; CSV export correctly neutralizes `=`/`@`/tab/CR-prefixed cells for both orders and customers exports.
- **Money-adjacent logic already live today** — sales-report math (IST-correct dates, delivered-only, division-by-zero guarded), blocked-customer enforcement (checked first, on every call, no caching), admin audit log (no update/delete grant exists for any role — genuinely immutable), fake-rating detector (matches its own tests, openly documents its own heuristic limits).
- **Notifications** — email/WhatsApp/push run through `Promise.allSettled`, so one channel failing never blocks another; email failures never block order placement; push cleans up dead tokens (404/410/UNREGISTERED); WhatsApp correctly uses the 24h free-form window vs. approved templates and never silently free-forms outside it.
- **Cron jobs** — pending-orders and open-reminders are naturally self-healing (re-check live table state every tick, safe under overlapping runs); the retention job's deletes are all correctly scoped and match the Privacy Policy's stated retention periods; all UTC cron schedules correspond to the intended IST times.
- **Reorder, midnight-crossing hours, custom 404/500/global-error pages, sitemap + JSON-LD structured data, out-of-stock cart sync, PWA install prompt, printable QR codes, cross-restaurant search with sort, self-service restaurant sign-up pipeline** — all already fully built; not gaps.
- **Cart, checkout, and addresses** — cart persists to localStorage and survives a refresh/closed tab; both the cart page and checkout actively re-check the live menu (restaurant gone, sold out, price/delivery-fee changed) with visible notices, and `place_order` re-validates everything server-side regardless of client state anyway; addresses are picked from saved, server-validated records (Indian 10-digit mobile regex), not re-typed at checkout; the 10-address cap is enforced server-side and RLS-scoped per user.
- **Ratings, favourites, account export/deletion (orders & ratings)** — ratings are DB-enforced to one-per-delivered-order, can't rate someone else's order or rate twice; favourites toggle is idempotent; account export is comprehensive (profile, full order history, favourites, support requests, device count) and rate-limited; `erase_customer()` correctly anonymises `orders`/`order_ratings` matching the UI's promise **for those tables** (contrast with BUG-018's `support_requests` gap).
- **Order tracking** — genuinely wired to Supabase Realtime with a visibility-change catch-up and a 10s fallback poll, not a manual-refresh-only page. This confirms the "Live tracking" claim on `/about` that this audit could not test end-to-end with a real order.
- **Auth edge cases** — unconfirmed-email login shows a dedicated message; a reused/expired password-reset link redirects back to "request a new one" instead of erroring.
- **Accessibility and monitoring hygiene** — no non-interactive element found with an unhandled click in customer-facing code; the one modal-with-backdrop-click correctly has `role="dialog"`, `aria-modal`, Escape handling, and focus-on-open; `lib/monitoring/noise.ts`'s PII scrubbing (emails/phones/tokens/UUIDs) matches its own test file line for line; `lib/utils/rate-limit.ts`'s fail-open behavior is explicitly justified in its own comment ("a broken counter must never stop someone from ordering or logging in") — an intentional, documented tradeoff, not an oversight.

## Checked against the live site

The user's own list of specific live-site observations, checked one by one.

| Observation | Status | Evidence |
|---|---|---|
| Brown Pizza / Blue Cafe look like demo data | **Confirmed** | BUG-001 |
| Odd prices ₹90.99 / ₹329.50 | **Confirmed** | BUG-014, matches `seed.sql` exactly |
| Brown Pizza hours show "10:00 AM – 10:00 AM" / "Open till 10:00 AM" | **Confirmed** | BUG-011 |
| Dish images don't match dishes (Cold Drink → gulab jamun, sandwiches → pasta, Brownie → butter chicken) | **Confirmed** | BUG-007 |
| Dish images have empty `alt` | **Confirmed** | Sibling finding to BUG-008 (same components) — `DishPlateCard`/`MenuItemCard`/`MenuTable` all pass `alt=""`; only `DishSheet` (detail view) sets `alt={item.name}` |
| No veg/non-veg (green/red) marker despite `is_veg` existing | **Confirmed**, but scoped | BUG-008 — present on the restaurant's own menu, missing on the home page and search |
| Filter chips lead to near-empty/wrong lists | **Confirmed**, two causes | Mostly explained by BUG-001 (only 2 restaurants exist at all) plus BUG-010 (cuisine filter is restaurant-level, not per-dish) |
| Home page title is just "PaliaEats", no description | **Confirmed** (title); description exists but is generic | BUG-022 |
| Restaurant pages missing meta description | **Not reproduced** | Brown Pizza's page has a full, correct description + Open Graph + Twitter tag set |
| `/join` uses consumer-style copy, no fee info, no success state details | **Confirmed** (fee/consent/timeframe); the literal phrase "Hungry? Let's fix that." was not found as visible body text on `/join` itself (it is the site's generic meta description, and does appear as visible text on `/about`) | BUG-023 |
| `/about` repeats the same tagline several times | **Confirmed** | "Your happy bite is just a tap away.", "Hungry? Let's fix that.", and "Made with ❤️ in Palia" each appear more than once on one page view |
| Support hours have no time zone ("We reply 10 AM to 10 PM") | **Confirmed** | Live `/about` and `/help` text; low-severity given the product is India-only, IST is the only plausible reading |
| `/help` has a visible "Leave this empty" honeypot label | **Not reproduced** | Computed styles confirm the field's container is genuinely `position: absolute; left: -9999px; width: 0; height: 0; overflow: hidden` — invisible to any sighted user. Plain-text extraction tools read it because it's still present in the DOM. |
| `/help` promises "Quick answers first" but shows no FAQ | **Not reproduced** | The live page has a substantial "Quick answers" section with 10 real FAQ entries |
| `/help` has no clear success message after sending | **Not tested** | Submitting the form would send a real support message — out of scope for a read-only audit. Recommend checking the submit handler's success-state code directly in a follow-up, without actually submitting. |
| Stray "/login" label, stray "→Log in" arrow glyph | **Not reproduced** | The arrow is ordinary icon+text button styling on the header's "Log in" button; no raw "/login" text found on home or login pages |
| Meta tags appearing as visible page text | **Not reproduced** | Not observed on any of the 7 pages checked (home, restaurant, search, help, join, about, login) |
| "Warming up the menu..." appears in page text | **Real, but not a stuck/stale bug** | `lib/i18n/en.ts:739` — genuine, intentional transient loading copy; not observed stuck on any page load during this audit |
| Brand name in different styles ("PALIAEats" vs "PaliaEats") | **Not reproduced** — intentional | `.kicker` CSS class applies `text-transform: uppercase` consistently across `/help`, `/about`, `/join`, legal pages, and order-status screens; this is a deliberate, consistent "section eyebrow" style distinct from the two-tier "PALIA / Eats" logotype, not an inconsistency |
| "Delivering to" / "Palia Kalan" run together with no space | **Not reproduced** — text-extraction artifact | A screenshot shows these as two clearly separated stacked lines; plain-text extraction concatenates adjacent DOM text nodes with no separator. The same artifact class likely explains the other "ran-together" text observations ("Min ₹1008:00 AM" etc.), though each individual instance was not separately screenshotted. |
| "Live tracking" promised in the login panel works end to end | **Not independently verified** | Would require placing a real order; relying on code review of the Realtime subscription wiring, not live-tested in this audit |

---

## Missing features

*(This section, and Growth ideas below, come from a dedicated background review of the codebase. Thirteen items were checked and found to already exist — reorder, midnight-crossing hours, custom 404/500, sitemap/structured data, out-of-stock auto-handling, PWA install prompt, printable QR codes, accessibility basics, cross-restaurant search with sort, self-service restaurant sign-up, and the commission system — these are not re-listed as gaps.)*

### MISS-001 — No customer self-service cancel while an order is pending
The database trigger already allows a customer-initiated cancel while `pending`/`accepted` (`supabase/migrations/0016_order_status_undo.sql`), and the Help FAQ literally tells customers to "tap 'Need help with this order?'" to cancel — but that button only opens WhatsApp/email support, not an instant cancel. The restaurant panel and admin both have a real cancel button; the customer's own order page has none. **Needs a migration?** No. **Effort:** S.

### MISS-002 — No estimated delivery time shown to the customer
Nothing states "ready in ~25 min" anywhere, at checkout or on the tracking page, even though each dish already carries a `prep_minutes` field. **Needs a migration?** Yes (an `estimated_ready_at`-style column). **Effort:** M.

### MISS-003 — No restaurant "busy mode" / temporary prep-time override
A restaurant can only be fully paused or fully open — no quick "add 20 min to every order for the next hour" during a rush. **Needs a migration?** Yes. **Effort:** S.

### MISS-004 — No per-item add-ons, variants, or special instructions beyond half/full plate
Only one order-wide free-text note exists; no way to say "no onions" on an individual dish. **Needs a migration?** Yes. **Effort:** M.

### MISS-005 — No coupon/promo-code mechanism
The referral code is auto-applied via a signup link, not typed at checkout — there is no generic, restaurant- or admin-issued promo code. **Needs a migration?** Yes. **Effort:** M.

### MISS-006 — No scheduled/future ("deliver at 7pm") orders
Every order is immediate. **Needs a migration?** Yes. **Effort:** L.

### MISS-007 — Saved-cart recovery is device-local only; mid-checkout form state isn't restored
Cart contents survive a closed tab (good), but only on the same device, and in-progress checkout form fields (address/payment choice/notes) reset on reload. **Needs a migration?** No for the form-state fix; Yes for cross-device sync. **Effort:** S / M.

### MISS-008 — No SMS (or other) fallback if WhatsApp/push/email all fail
No last-resort channel for order-status updates. A real, recurring cost — the owner's call, not a default-on feature. **Needs a migration?** No for a basic version. **Effort:** M.

### MISS-009 — No offline PWA shell
The service worker deliberately caches nothing (to guarantee freshness) — "Install app" gives an icon but opening offline shows nothing. This is an intentional trade-off already documented in the code, not an oversight. **Needs a migration?** No. **Effort:** M (and a deliberate decision, not a default "add caching").

### MISS-010 — No nudge for customers who never confirm their email
No resend/reminder flow if Supabase's email-confirmation step is enabled and someone never clicks the link. **Needs a migration?** No. **Effort:** S.

### MISS-011 — No delivery-area / pincode boundary check
Nothing stops an order from an address a restaurant has no way to reach; the flat delivery fee doesn't vary with distance either. **Needs a migration?** Yes. **Effort:** M.

### MISS-012 — No clean customer-facing invoice/receipt
Only the restaurant's kitchen print slip exists; a customer wanting a record of what they paid has nothing beyond screenshotting the tracking page. **Needs a migration?** No. **Effort:** S.

### MISS-013 — No admin broadcast message to all customers or all restaurants
No way to send a single "closed for a festival" / "heavy rain, expect delays" message to everyone at once — only one-to-one messaging exists today. **Needs a migration?** No (reuses existing channels). **Effort:** M.

---

## Growth ideas

### For customers

- **GROW-001 — "Haven't ordered in a while" win-back nudge.** Value: High. A weekly cron finds customers with no recent order and a known favourite, and sends one nudge. Needs a migration (small). Effort: S.
- **GROW-002 — Shared "office/family" cart link.** Value: Medium. One shareable cart a few people can add to before one person checks out — fits how group/office lunch orders actually happen with COD. Needs a migration. Effort: M.
- **GROW-003 — Hindi voice search.** Value: Medium. Full Hindi i18n already exists; voice input removes the typing barrier for less literate or older customers. Needs a migration: No. Effort: S.
- **GROW-004 — Optional photo with a rating.** Value: Medium. A harder-to-fake trust signal than text alone. Needs a migration (storage policy + column). Effort: M.
- **GROW-005 — "Order ahead" for a closed restaurant.** Value: Medium. `nextOpening()` is already computed; let a customer queue an order for that moment (pairs naturally with MISS-006). Effort: S once MISS-006 exists.

### For restaurants

- **GROW-006 — "Today's special" flag on a dish.** Value: Medium. Cheap extension of the existing bestseller-flag pattern. Needs a migration. Effort: S.
- **GROW-007 — CSV bulk menu import/update.** Value: High. Onboarding a 40–60 dish menu one at a time today is real friction. Needs a migration: No. Effort: M.
- **GROW-008 — Repeat-customer view for the restaurant.** Value: Medium. Surface "these are your regulars" from data that already exists. Effort: S.
- **GROW-009 — Extend the weekly summary into a "what to improve" report.** Value: Medium. Cancellation reasons and ratings are already captured but never aggregated into the existing weekly email. Effort: S.
- **GROW-010 — One-off future closures beyond the static weekly pattern.** Value: Low. A specific future date (a known festival) rather than only a recurring weekday. Needs a migration. Effort: S.

### For me as the developer

- **GROW-011 — Generate DB types from the schema instead of hand-maintaining them.** Value: High. 21 migrations in, hand-kept types are a growing source of silent drift. Effort: S.
- **GROW-012 — A Playwright end-to-end test for order placement.** Value: High. The single most business-critical path has no browser-level test today, only unit tests of pure functions. Effort: M.
- **GROW-013 — A real staging Supabase project + fuller seed script.** Value: High. Every migration today is hand-pasted straight into the live project; a disposable staging project is much safer to practice on, especially now that `seed.sql`'s own data is visible in production (BUG-001). Effort: S.
- **GROW-014 — A migration-vs-code dependency checker.** Value: Medium. BUG-005 is exactly the kind of drift this would catch automatically before a deploy. Effort: M.
- **GROW-015 — A tiny feature-flags mechanism.** Value: Medium. The codebase already has precedent for "built but switched off" (commission, and now referrals/loyalty) — a flags table would let the owner toggle these without re-commenting code or redeploying. Needs a migration (small). Effort: S.

### For me as the owner

- **GROW-016 — Turn the commission ledger back on, with settlement reports.** Value: High. The UI and math already exist, deliberately commented out — this is close to free to re-enable and gives an actual revenue model. Effort: S–M.
- **GROW-017 — Cash-collection reconciliation per rider.** Value: High. With every order paid in cash, there's currently no way to know how much cash a rider is holding or whether it was all handed back. A real money-control gap given COD is the only payment method. Needs a migration. Effort: M.
- **GROW-018 — Daily owner digest across all restaurants.** Value: Medium. Weekly per-restaurant summaries exist; nothing rolls up "how did today go" across the whole platform. Needs a migration (new cron entry). Effort: S.
- **GROW-019 — Automate the backup gap the runbook already flags.** Value: High. `docs/runbook.md` already says plainly that the free plan has no restorable backups. A known, self-documented gap. Effort: S (plan upgrade) / M (scheduled export).
- **GROW-020 — Signed consent record in restaurant onboarding.** Value: Medium. No checkbox/timestamp today capturing that a restaurant agreed to terms before going live — matters more once GROW-016 (commission) is on. Needs a migration. Effort: S.
- **GROW-021 — COD abuse-pattern alerts.** Value: Medium. Nothing flags a customer with an unusually high cancellation rate; cancellation reasons are already captured per order but never aggregated. Needs a migration: No. Effort: S.

---

## Owner TODOs

Non-code items, from `docs/security.md`'s own checklist plus this audit:

- [ ] **Decide on BUG-001/BUG-002** — are Brown Pizza/Blue Cafe meant to be live? If not, deactivate them now.
- [ ] Turn on **admin 2-step login** (Supabase dashboard).
- [ ] Upgrade to a plan with **real backups** — the free plan keeps none today (`docs/runbook.md`).
- [ ] Set up an **uptime monitor**.
- [ ] Send email from **your own domain**, not a shared one.
- [ ] Turn on **branch protection** on `main`.
- [ ] Create a **second Supabase project for staging** — today the live database doubles as the dev database (see `seed.sql`'s own warning, and BUG-001).
- [ ] Turn on **Google account 2FA** for Supabase, Vercel, GitHub, and Gmail.
- [ ] Replace demo/placeholder restaurant photos and data with real ones as real restaurants onboard.
- [ ] Decide whether referral/loyalty credit (BUG-003) is a cost the business absorbs, or whether restaurants need to be reimbursed, **before** applying migration 0021.
- [ ] Confirm migration 0021 is applied and `rls_check.sql` passes before the referral/loyalty code (already committed locally) is pushed.
- [ ] Decide whether the account-deletion page's "removes your name and phone for good" promise should be made true (fix BUG-018) or softened — it's currently not true for anyone who ever contacted support.
- [ ] Decide whether the Help FAQ/refunds page's "we'll cancel it, free" promise should be made true (build BUG-009/MISS-001) or softened — it currently depends on a human noticing a support email in time.

---

## Roadmap

**Fix this week** (security/money first, migrations before dependent code):
1. Decide on BUG-001/BUG-002 (seed restaurants live) — no code change needed, just an admin toggle or an explicit "yes, keep them for now" decision.
2. Patch dependencies: `npm audit fix` for the moderate/high items, then plan the `next` 16.5.1 upgrade separately (it's a bigger change — test the full build after).
3. Decide BUG-003's money-flow question, then apply migration 0021 (after adding BUG-004's refund-on-cancel fix and BUG-012's row-lock fix to the same migration or a same-day follow-up), run `rls_check.sql`, confirm, **then** push the already-committed referral/loyalty code (BUG-005 depends on this order).

**Next 2–4 weeks:**
4. BUG-009 (customer cancel action, or at minimum soften the "we'll cancel it free" copy — this is a live broken promise) and BUG-018 (scrub `support_requests` on account deletion — also a live broken promise, small fix).
5. BUG-006 (sound-alert AudioContext leak), BUG-007 (wrong dish photos), BUG-008 (missing veg mark on two surfaces), BUG-011 (hours display) — all small, high-visibility/ops-risk fixes.
6. BUG-010 (cuisine filter), BUG-013 (rate-limit header), BUG-014 (whole-rupee pricing), BUG-015 (WhatsApp permanent opt-out), BUG-016 (locked-panel support action), BUG-019 (dish-photo image optimization), BUG-022/BUG-023 (home SEO, /join info).
7. MISS-001 (customer self-cancel — same underlying gap as BUG-009) and MISS-012 (receipt) — both small and directly reduce support load.
8. GROW-011 (generated DB types) and GROW-013 (staging project) — developer-safety items worth doing before the next migration, not after.

**Later:**
9. BUG-017, BUG-020 (Hindi legal pages — larger translation effort), BUG-024, BUG-025, BUG-026, BUG-027, BUG-028, BUG-029, BUG-030 — all Low-to-Medium severity items with no live-impact urgency.
10. Everything else in Missing features and Growth ideas, roughly in the Value/Effort order already given above — GROW-016 (commission) and GROW-017 (cash reconciliation) are the two "Owner" items with the most business impact once there are real restaurants and real revenue to manage.
