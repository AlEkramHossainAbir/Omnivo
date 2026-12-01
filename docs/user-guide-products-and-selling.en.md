# Omnivo user guide: add products, buy stock and sell

This guide shows how to add a product, bring its stock in from a supplier, pay the supplier, and sell it: at the
counter (POS), on credit to a customer, and in the online shop. It uses one real example from start to end:
**KitKat 2 Finger**, bought from the supplier **Rashed**.

The app has eight modules in the left rail: **Home, Sell, Buy, Stock, Accounts, Shop, Reports, Setup**. In this
guide, "Stock → Products" means: click **Stock** in the rail, then **Products** in the menu next to it. On a phone,
the modules are the top row and the links are the row under it.

## The example in numbers

| What | Value |
|---|---|
| Product | KitKat 2 Finger |
| Supplier | Rashed |
| Bought | 5 boxes |
| Price per box | ৳700 |
| Pieces in a box | 42 pcs |
| Total paid | 5 × ৳700 = **৳3,500** |
| Pieces in stock | 5 × 42 = **210 pcs** |
| Cost of one piece | ৳3,500 ÷ 210 = **৳16.67** |
| Expiry date | 17 Nov 2027 |

Omnivo always counts stock in the product's **base unit** (here, pieces). A box is a **pack**: a bigger unit that
holds a fixed number of base units.

## Part 1. Before you start (one time only)

A new workspace already has most of what you need:

- **A warehouse:** "Main store" (code `MAIN`). Stock always lives in a warehouse. See it in Stock → Warehouses.
- **Units:** pcs, dozen, kg, g, m, l, ml, box and carton. A box or carton has no fixed size: each product says how
  many pieces its box holds. See them in Stock → Units.
- **VAT rates:** VAT 15% (the default), 10%, 7.5%, 5%, Zero-rated and Exempt.
- **Cash account:** "1110 Cash in hand".

Do these once, if you need them:

1. **Categories (optional):** Stock → Categories → **Add category**. For example: Chocolate, Biscuits, Drinks.
   Categories help you find products and filter reports.
2. **bKash or bank accounts:** if you take or pay money by bKash, Nagad or a bank, add each one in Accounts →
   Chart of accounts, under "Mobile wallets (bKash, Nagad)" or "Bank accounts". Without them, only cash can be
   picked.
3. **Opening cash:** go to Accounts → **Opening balances**. Pick your first day on Omnivo, and type the cash in the
   drawer on "1110 Cash in hand" (Debit), and what each bank or bKash account holds. Click **Post opening
   balances**. Without this, Omnivo thinks the drawer started empty, so the first payment you make from cash shows
   as a minus on Home → Overview (for example **-৳3,500** after you pay a supplier).

## Part 2. Add a product

Go to **Stock → Products → Add product**. The form has four cards.

### Basics

| Field | KitKat example | Notes |
|---|---|---|
| Name | KitKat 2 Finger | The name you see everywhere. |
| Code | (leave empty) | Omnivo gives the next number, like P-00001. |
| Type | Goods (kept in stock) | Use "Service (not stocked)" only for things with no stock, like delivery or repair. |
| Category | Chocolate | Optional. |
| Description | (optional) | |

### Units and packs

| Field | KitKat example | Notes |
|---|---|---|
| Base unit | pcs | The unit stock is counted in. |
| Add a pack → Pack | box | |
| Holds | 42 | So 1 box = 42 pcs. |
| Pack price | (leave empty) | Empty means the piece price × 42. Type a price only if a full box sells for less. |
| Sell in | pcs | The unit new sales start in. |
| Buy in | box | The unit new bills and orders start in. |

### Versions

Keep **One version** for a normal product. Choose "With variants" only when one product comes in sizes or
colours, each with its own price (for example, a shirt in S, M, L). Part 10 shows a full example.

| Field | KitKat example | Notes |
|---|---|---|
| SKU | (leave empty) | Omnivo makes one from the code. |
| Barcode | Scan the wrapper | Then a scanner finds the product at the POS. |
| Sale price per pcs | your price, for example ৳20 | Choose "Includes VAT" if the price already has VAT in it. |
| VAT rate | Exempt, or the workspace default | Keep the default (VAT 15%) only if you charge VAT on this product. |

### Stock tracking

| Field | KitKat example | Notes |
|---|---|---|
| Tracking | Batch or lot | Food and medicine: each delivery has a lot. |
| Batches have an expiry date | ticked | Without this tick, the expiry date box never shows. |

Click **Add product**. You see the toast "KitKat 2 Finger added".

### Other kinds of products

- **No expiry, all pieces the same** (soap holder, T-shirt): Tracking = **None**.
- **Each piece has its own number** (mobile phone, machine): Tracking = **Serial number**. You type the numbers
  when the goods come in.
- **Sold by weight** (rice, sugar): Base unit = **kg**. A 50 kg sack can be a pack that holds 50.
- **Many products at once:** Stock → Imports takes a CSV file. All rows go in, or none do.

## Part 3. Add the supplier

Go to **Buy → Suppliers → Add supplier**.

| Field | Example | Notes |
|---|---|---|
| Name | Rashed | |
| Phone | the supplier's phone | Optional, but useful. |
| Payment terms | 0 days | 0 = you pay when the goods come. Use 7, 15 or 30 if the supplier gives you credit. |
| Address, BIN, bank accounts | optional | |

Click **Add supplier**.

## Part 4. Bring the stock in

There are three ways. For a shop that buys and gets the goods on the same day, **Way A** is the shortest.

### Way A (recommended): one supplier bill

The bill itself brings the goods into stock. You do not need a purchase order or a separate goods receipt.

1. Go to **Buy → Supplier bills → New bill**.
2. Fill in the top of the bill:

   | Field | Example | Notes |
   |---|---|---|
   | Supplier | Rashed | |
   | Bill date | the day you bought | |
   | Supplier's bill number | the number on the memo | If the supplier gave you a memo. Each number of a supplier is entered once. |
   | Receive at | Main store | **Important.** Without it, the goods do not come into stock. |
   | Prices include VAT | off | Leave it off unless the supplier's price has VAT inside it. |

3. Add the line:

   | Item | Unit | Quantity | Price | VAT rate |
   |---|---|---|---|---|
   | KitKat 2 Finger | box | 5 | 700 | Exempt (if Rashed charges no VAT) |

4. Check that the line amount is **৳3,500**. If it says ৳4,025, the VAT rate is still 15%: change it.
5. Under the line, in "Received by this bill", fill in the batch:

   | Field | Example | Notes |
   |---|---|---|
   | Lot number | KK-271117 | The batch number printed on the box. If there is none, make one up. Use a new one for each delivery. |
   | Expiry date | 17 Nov 2027 | |
   | Made on | (optional) | The date the goods were made, if printed. |

6. Click **Post bill**.

Posting does three things at once:

- the bill gets its number and records that you owe Rashed ৳3,500;
- a goods receipt (GRN) is posted for you, and 210 pcs come into Main store;
- the stock's value (৳3,500) is booked in the accounts.

A posted bill never changes. If you made a mistake, fix it with a purchase return or a debit note (Buy menu).

If your workspace has approval levels (Setup → Approval levels), the button says **Submit for approval**
instead, and the last approval posts the bill.

### Way B: purchase order, then goods receipt, then bill

Use this when you order first and the goods come later, or when a manager must approve the order.

1. **Buy → Purchase orders → New purchase order.** Pick the supplier and "Deliver to" (Main store), add the lines
   (KitKat, box, 5, ৳700), then click **Submit for approval**. With no approval levels, it is approved at once.
2. When the goods arrive, open the order and click **Receive goods**. Type the accepted quantity, the lot number and
   the expiry date, then click **Post goods receipt**. The stock is now in.
3. When the supplier's bill comes, open the goods receipt and click **Make bill**, then **Post bill**.

### Way C: opening stock only

**Stock → Adjustments** adds or removes stock without a supplier. Use it only for the stock you already had on the
first day, or to fix stock after a count. It does not record a purchase, so the supplier, the purchase report and
what you owe never show it. Part 10 shows how to enter opening stock with its cost.

## Part 5. Pay the supplier

If you paid Rashed on the spot, record it now. If you bought on credit, do it on the day you pay.

1. Go to **Buy → Supplier payments → New payment**.
2. Fill in:

   | Field | Example |
   |---|---|
   | Supplier | Rashed |
   | Paid by | Cash (or bKash, bank, cheque) |
   | Paid from | 1110 Cash in hand (or the bKash or bank account) |
   | Amount | 3,500 |

3. Click **Apply oldest first**. The money is applied to the supplier's unpaid bills, oldest first.
4. Click **Post payment**. The bill now shows **Paid**.

To see what you owe each supplier: Reports → Payables aging.

## Part 6. Check the stock

- **Stock → Stock on hand:** KitKat 2 Finger shows **210 pcs**.
- Open the product's stock card: the value is **৳3,500**, about **৳16.67** a piece.
- **Stock → Batches and expiry:** lot KK-271117 with expiry **17 Nov 2027**. A batch turns orange 30 days before
  it expires and red once it has expired.

## Part 7. Sell

Pick the way that fits the sale:

| Sale | Use | Where |
|---|---|---|
| A walk-in customer pays now at the counter | POS | Sell → POS |
| A known customer (a shop, a company) buys, maybe on credit | Invoice | Sell → Invoices |
| A shopper orders on your website | Online shop | Shop → Shop orders |

All three take the stock out of the warehouse and book the sale. For a batch product, Omnivo suggests the batch
that expires first.

### 7a. Sell at the counter (POS)

**One time: add a register.** Go to **Setup → POS registers → Add register**.

| Field | Example | Notes |
|---|---|---|
| Code | POS1 | It is printed on every receipt, so it never changes. |
| Name | Front counter | |
| Warehouse | Main store | The goods leave from here. |
| Cash account | 1110 Cash in hand | Always needed: change is given in cash. |
| bKash, card and other methods | an account, or "Not taken here" | |
| Most discount a cashier may give (%) | for example 5 | |
| Receipt paper | 80 mm or 58 mm | The width of your receipt printer's roll. |
| Receipt footer | "Goods once sold are exchanged within 7 days with this receipt." | |
| Cash over and short account | 5350 Cash over and short | An income or expense account. If you do not have it, add it in Accounts → Chart of accounts. |
| Lock the POS after | 5 minutes | Locks with the device PIN when nobody uses it. |
| Returns allowed for (days) | 7 | 0 = the same day only. |

**Every day:**

1. Go to **Sell → POS**. The first time on a device, it asks "Which counter is this?": pick POS1 and click
   **Use this register**.
2. **Open a shift:** count the cash in the drawer, "By notes" or "As a total", then click **Open shift**.
3. **Sell:** scan the barcode, or type the name in "Scan or search". The item goes into the cart. Change the
   quantity in the cart (for example 3 pcs). Press **F4** to pick a customer; walk-in is the default.
4. Click **Pay ৳60** (or press **F12**). In "Take payment", type what the customer gave (cash, bKash, or both),
   then click **Complete sale**. The screen says how much change to give, and the receipt prints.
5. Click **New sale** for the next customer.
6. **At the end of the day:** open the shift menu in the top bar, click **Close shift**, count the drawer again and
   click **Close the shift**. Omnivo shows the difference ("৳20 short", "No difference") and you can print the Z
   report.

Useful keys: **F2** search, **F4** customer, **F6** return, **F7** bill discount, **F8** hold the bill, **F9** held
bills, **F12** pay, **?** shows all keys.

The POS works without internet. Sales made offline are kept on the device and sent when the connection is back.

**A customer brings goods back:** press **F6** (Return), type the receipt number, tick what came back, then pay
the money back or use it on a new sale (an exchange).

### 7b. Sell to a customer on credit (invoice)

1. **Sell → Customers → Add customer** (once per customer): name, phone, address, and a credit limit if you want
   one.
2. **Sell → Invoices → New invoice.** Pick the customer. In "Deliver from", pick Main store.
3. Add the lines: for example KitKat 2 Finger, box, 2. Omnivo fills the price from the product (2 × 42 × ৳20).
   For a batch product, pick the batch (the one that expires first is suggested).
4. Click **Post invoice**. The goods leave Main store on a challan of their own, and the customer now owes the
   total.
5. When the customer pays: **Sell → Money receipts → Record payment.** Pick the customer, the method and the
   account, type the amount, click **Apply oldest first**, then click **Save receipt**. A money receipt is
   posted when it is saved.

To see who owes you: Reports → Receivables aging.

For bigger customers you can also go step by step: Quotation → Sales order → Delivery (challan) → Invoice.

### 7c. Sell in the online shop

**One time:** set up the shop in **Shop → Shop settings** (name, address, warehouse, delivery zones, payment) and
click **Open the shop**.

**For each product:**

1. **Shop → Catalog → Add to shop.** Pick KitKat 2 Finger and a shop category, then click **Add to shop**. This
   makes a draft listing and opens its editor.
2. In the editor, fill in:
   - **Photos:** up to 4. Write what each photo shows (alt text); it is required. The first photo is the one on the
     shop's card.
   - **Price and sale:** the shop price, and an optional sale with its days.
   - **Description:** sections with a heading and text, like "Ingredients" and "Storage".
   - **Search engines:** optional words for Google.
3. Click **Save**, then **Show in the shop**. The product shows in the shop within a minute.

**When an order comes in** (Shop → Shop orders, the New tab):

1. Open the order. If it has no sales order yet, click **Make the sales order**.
2. Pack the goods, then click **Mark packed** and pick the batch. If you use Steadfast, the parcel can be booked
   here.
3. When the courier picks the parcel up, click **Mark shipped** (with Steadfast this happens by itself).
4. When the shopper gets it, click **Mark delivered**. This posts the invoice. For cash on delivery, type what the
   rider collected.
5. If the parcel comes back, use **Receive the return** (all of it) or **Record what came back** (part of it).

## Part 8. Everyday checks

| Question | Where |
|---|---|
| How did we do today and this month? | Home → Overview |
| What is running low? | Stock → Reorder, and the "Low stock" card on Overview |
| What expires soon? | Stock → Batches and expiry |
| What sold, and what was the margin? | Reports → Sales report |
| Who owes us? Whom do we owe? | Reports → Receivables aging, Payables aging |
| Did the cash drawer match? | Sell → POS shifts |

## Part 9. Common mistakes

| Mistake | What happens | How to avoid it |
|---|---|---|
| "Batches have an expiry date" not ticked | No expiry date box on the bill | Tick it when you add the product. |
| "Receive at" empty on the bill | The bill is posted but no stock comes in | Always pick the warehouse. |
| VAT rate left at 15% for a supplier who charges no VAT | The bill total is ৳4,025, not ৳3,500 | Pick Exempt on the line, and check the total. |
| Price typed per piece on a box line | The bill is 42 times too small | On a box line, type the price of one box (৳700). |
| Stock added with an adjustment instead of a bill | No purchase and no supplier record | Use a supplier bill for anything you buy. |
| A new delivery uses the old lot number | Two expiry dates are mixed | Use a new lot number for each delivery. |
| Cash paid out before the opening cash is in | "Cash and bank" on the Overview shows a minus, like -৳3,500 | Enter the opening cash first (Part 1, step 3). |
| Goods sent back to the supplier with Stock → Adjustments, "Damaged" | The goods are booked as a loss, and the supplier never owes you the money | Use Buy → Purchase returns, then a debit note (Part 11). |

## Part 10. A product in two sizes, with stock you already have

This example adds one product that comes in two sizes, then enters the stock that is already on the shelf.

| Size | Bottles on the shelf | Buying price | Sale price |
|---|---|---|---|
| COSRX Salicylic 50 ml | 2 | ৳400 | ৳500 |
| COSRX Salicylic 150 ml | your count | ৳780 | ৳1,000 |

You never type the buying price on the product. Omnivo takes the cost from the document that brings the stock in
(an adjustment, a goods receipt or a supplier bill), and keeps an average cost for each size.

### 10a. Add the product with two variants

Go to **Stock → Products → Add product**.

**Basics**

| Field | Example | Notes |
|---|---|---|
| Name | COSRX Salicylic | Do not put the size in the name. The size goes on the variants. |
| Code | (leave empty) | |
| Type | Goods (kept in stock) | |
| Category | Skin care | Optional. |

**Units and packs**

| Field | Example | Notes |
|---|---|---|
| Base unit | pcs | One bottle is one piece. Do not pick ml: with ml, 2 bottles of 50 ml would count as 100 ml of stock. |
| Packs | none | Add a pack only if you buy or sell them by the box. |
| Sell in | pcs | |
| Buy in | pcs | |

**Versions**

1. Choose **With variants**.
2. Option: `Size`. Values: `50 ml, 150 ml` (separate the values with commas).
3. Click **Create the variants**. Two rows appear, one for each size.
4. Fill in each row:

   | Variant | SKU | Barcode | Sale price per pcs |
   |---|---|---|---|
   | 50 ml | (leave empty) | scan the bottle | 500 |
   | 150 ml | (leave empty) | scan the bottle | 1000 |

5. Choose "Includes VAT" or "Before VAT" for the prices. The VAT rate is one for the whole product, so both sizes
   use the same rate. Choose Exempt if you do not charge VAT.

Each variant has its own SKU, barcode, price and stock. With variants, the barcode and the price are on the
variant rows, never on a pack.

**Stock tracking**

| Choice | When |
|---|---|
| None | The simplest choice. Every bottle is the same. |
| Batch or lot, with "Batches have an expiry date" ticked | You want to see which bottles expire soon. Then every stock entry asks for a lot number and an expiry date. |

Click **Add product**.

### 10b. Enter the stock you already have

The bottles are already on the shelf, so this is opening stock, not a purchase. Go to
**Stock → Adjustments → New adjustment**.

| Field | Example |
|---|---|
| Warehouse | Main store |
| Direction | Stock in |
| Reason | Opening stock |

Add one line for each size:

| Item | Quantity | Cost per pcs |
|---|---|---|
| COSRX Salicylic · 50 ml | 2 | 400 |
| COSRX Salicylic · 150 ml | your count | 780 |

Click **Post adjustment**. Then:

- **Stock → Stock on hand** shows each size on its own row.
- The average cost is ৳400 for 50 ml and ৳780 for 150 ml.
- The sales report shows a margin of ৳100 on each 50 ml bottle and ৳220 on each 150 ml bottle.

**Always type the cost.** If the cost box is empty, Omnivo uses the cost the item has now. A new product has no
cost yet, so its stock would be worth ৳0 and every sale would look like 100% profit.

### 10c. When you buy more

Do not use an adjustment for new stock you buy. Use a supplier bill (Part 4, Way A): pick the size on the line, for
example "COSRX Salicylic · 150 ml", 6 pcs at ৳780. The bill records the purchase and what you owe, and the average
cost of that size updates by itself.

### 10d. Sell it

- **POS and invoices:** scan the bottle, or search "COSRX". Each size shows as its own item with its own price.
- **Online shop:** add each size on its own (**Shop → Catalog → Add to shop**). One shop listing is one variant, so
  the 50 ml and the 150 ml get one listing each.

## Part 11. Send goods back to the supplier

This part uses the KitKat example again. The 5 boxes (210 pcs) from Rashed are damaged, and Rashed takes them
back. The bill (৳3,500) is already posted and paid.

Sending goods back takes **two documents**:

| Document | What it does | Where |
|---|---|---|
| Purchase return | Takes the goods out of stock. It moves **no money**. | Buy → Purchase returns |
| Debit note | Takes the money off the bill. Because the bill is paid, the money becomes what the supplier owes **you**. | Buy → Debit notes |

Then you choose what happens to that money:

- **11c.** The supplier pays it back (cash, bKash or bank), or
- **11d.** You use it to buy other goods from the same supplier.

Do not use Stock → Adjustments with the reason "Damaged" for goods the supplier takes back. An adjustment books the
goods as a loss, and the supplier never owes you anything. Use an adjustment only for goods that nobody takes back
(thrown away, broken in your own shop).

### 11a. The purchase return (goods go back)

Go to **Buy → Purchase returns → New return**.

| Field | Example | Notes |
|---|---|---|
| Supplier | Rashed | |
| Date | the day the goods left | |
| Reason | Damaged | Other reasons: Expired, Wrong item sent, Quality problem, Did not sell, Other. |
| Sent from warehouse | Main store | Filled in from the goods receipt. |

1. Click **Add from goods receipts** and pick the goods receipt the bill made. Its lines are added.
2. Change the quantity to what goes back. For all of it: 5 boxes. For part of it: for example 1 box. Under the line
   you see how much can still go back.
3. Click **Post return**.

The goods leave Main store at the cost they came in at (৳700 a box). Stock on hand goes down.

If the goods were received but **not billed yet** (Way B in Part 4, before "Make bill"), you are done here: the
return lowers the purchase order, and the bill you make later bills only what you kept. You do not need a debit
note.

### 11b. The debit note (the money comes off the bill)

On the posted return's page, click **Write debit note**. Or go to **Buy → Debit notes → New debit note**.

| Field | Example | Notes |
|---|---|---|
| Supplier | Rashed | |
| Bill | the KitKat bill | The debit note takes money off this bill, at the bill's own price and VAT. |
| Reason | Goods sent back | |
| Supplier's credit note (Mushak 6.7) | (optional) | The number on the supplier's credit note, if they gave you one. |

1. Click **Add returned goods**. The goods from the return are added at the bill's price: 5 boxes × ৳700 =
   **৳3,500**.
2. Click **Post debit note**.

The bill was already paid, so the ৳3,500 can't come off what you owe. It becomes money **Rashed owes you**. On
Home → Overview, "Owed to suppliers" shows "৳3,500 paid in advance". The debit note's page says "৳3,500 is not
applied to a bill yet".

If the bill was **not paid yet**, the debit note takes the ৳3,500 off the bill, and you simply pay less (or
nothing). Steps 11c and 11d are then not needed.

### 11c. Get the money back

Use this when Rashed gives you the money.

1. Open the debit note (Buy → Debit notes) and click **Record money back**. Or go to **Buy → Supplier refunds →
   Record money back**.
2. Fill in:

   | Field | Example | Notes |
   |---|---|---|
   | Supplier | Rashed | |
   | Paid back on | the debit note | It shows what is left on it: "৳3,500 left". |
   | Amount | 3,500 | Up to what is left. Type less if he pays only part now. |
   | Paid by | Cash (or bKash, bank, cheque) | |
   | Received into | 1110 Cash in hand (or the bKash or bank account) | |
   | Reference | (optional) | For example the bKash TrxID or the cheque number. |

3. Click **Save refund**. It is posted at once.

Cash in hand goes up by ৳3,500, and Rashed owes you nothing more. If a cheque bounces later, open the refund and
click **Void refund**: Rashed then owes the money again.

### 11d. Use the money to buy other goods

Use this when Rashed gives you other goods (or new KitKat) in place of the money. For example, he sends 4 boxes of
Dairy Milk at ৳900 a box (৳3,600) in place of the damaged KitKat.

1. **Add the new product** if it is not in Omnivo yet (Part 2).
2. **Post a bill for the new goods** (Part 4, Way A): Buy → Supplier bills → New bill, supplier Rashed, Receive at
   Main store, the line Dairy Milk, box, 4, ৳900, its lot and expiry. Click **Post bill**. The stock comes in, and
   you now owe Rashed ৳3,600.
3. **Apply the debit note to that bill:** open the debit note and click **Apply money**. In the dialog, click
   **Apply oldest first** (or type ৳3,500 against the new bill), then click **Save**.

   | | Amount |
   |---|---|
   | New bill | ৳3,600 |
   | Debit note applied | − ৳3,500 |
   | Still to pay | ৳100 |

4. **Pay what is left**, if anything: Buy → Supplier payments → New payment, ৳100 (Part 5).

What if the new goods cost less than the debit note? For example, they cost ৳3,000: the bill shows Paid, and ৳500
stays on the debit note. Use it on his next bill (**Apply money** again), or take it back in cash (11c).

To replace the damaged goods with **the same product**, do the same: post a new bill for the new KitKat boxes (with
a new lot number), then apply the debit note to it.

### 11e. Check

- **Stock → Stock on hand:** the damaged goods are gone.
- **Buy → Debit notes:** the "Not applied" column shows ৳0 once the money is back or used.
- **Reports → Payables aging:** what you owe Rashed, or what he still owes you ("in advance").
- **Home → Overview → Cash and bank:** goes up when the money comes back (11c), not when the goods go back.

## Quick path for the next product

1. Stock → Products → **Add product** (base unit, pack, Buy in, Sell in, price, tracking).
2. Buy → Suppliers → **Add supplier** (only if new).
3. Buy → Supplier bills → **New bill** → Receive at Main store → line, lot, expiry → **Post bill**.
4. Buy → Supplier payments → **New payment** → Apply oldest first → **Post payment**.
5. Sell at the POS, by invoice, or add it to the shop: Shop → Catalog → **Add to shop** → **Show in the shop**.
