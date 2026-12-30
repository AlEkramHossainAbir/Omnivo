# Omnivo video: prompt, script and pictures

This folder has everything to make one video that explains the Omnivo panel.

- **Full video:** 71 scenes, about 9 min 27 s.
- **Short cut:** 21 of the same scenes, about 3 min 4 s (part 4).
- **Voice:** Bangla. **Screens and menu names:** English, as in the app.
- **Style:** a slider. One still picture per scene, very little movement.

## What is in the folder

| Path | What it is |
| --- | --- |
| `images/slides/` | The 71 pictures of the video, in order. The click marks are already drawn on them. |
| `images/clean/` | The same screens with no marks. Use them only to draw your own marks. |
| `scenes.json` | The same script as data: picture, menu path, place of the mark (in % of the picture), voice, seconds. |

Every picture is 3072 × 1728 (16:9).

**The marks on the pictures:** ① is the module on the left and ② is the link in its menu (dashed
boxes). The solid box is the thing to act on. **CLICK** with a cursor means "press this".
**LOOK** means "read this".

## How to use it

1. Upload the pictures from `images/slides/` to your video tool. Keep the file names.
2. Paste the master prompt (part 1).
3. Paste the scenes (part 2) after it. If the tool has a text limit, paste one chapter at a time
   and join the parts at the end. The master prompt goes first every time.
4. Check the result with the list in part 5.

Use a tool that can show **your own pictures without changing them**: a slide or presentation
video tool, or a normal video editor. A tool that makes new video from text or from a picture will redraw
the screens, and the words on them will be wrong.

## Part 1. Master prompt

```text
Make a product walkthrough video for "Omnivo", a cloud ERP for shops and traders in Bangladesh.
The viewer is a business owner or a staff member who has never seen the software. After the video
they must know what is in the panel, where each thing is, and which button to press.

FORMAT
- 16:9, 1920x1080, 30 fps. A calm slide show: one scene = one still picture that I give you.
- Follow the SCENES list exactly: same order, same picture, same voice text. Add no scene, skip none.
- The seconds are a guide. The voice decides the real length: a slide stays until its sentence ends,
  plus 0.7 second of silence.

PICTURES (most important rule)
- Use my pictures exactly as they are. Never redraw, regenerate, restyle, crop, blur, recolor or
  translate them. Every word and number on the screen must stay readable and unchanged.
- Orange marks are already on the pictures: dashed boxes 1 and 2 show the menu path, the solid box
  with CLICK or LOOK shows the target. Keep them fully visible. Do not add a second cursor, arrow or circle.
- Screen scenes: background #F6F7F9. Put the picture at 1632x918, centered, 40 px from the top, with
  rounded corners (14 px), a 1 px border #E4E7EC and a very soft shadow. Nothing covers the picture.
- Title cards (type "title card"): show the picture full screen, with no text added.

TEXT ON SCREEN
- Under the picture, one line, centered: the "Text on screen" of the scene. Font Geist or Inter,
  semibold, 38 px, color #0F1728. If the scene has a menu path, put it before the text as a small label
  in brand blue #1F47B5, for example "Buy > Goods receipts". No other text, no emoji, no stickers.

MOVEMENT (keep it small)
- Between scenes: a simple slide to the left, 0.4 second. Before and after a title card: a 0.4 second fade.
- Inside a scene: nothing moves, with one exception. When the voice names the button, a soft orange glow
  (#E8590C) around the solid box may pulse once, 0.6 second. If the tool can't do this, leave it out.
- No zoom, pan, 3D, tilt, spin, bounce, particles, glitch, stock footage or avatars.

VOICE
- Language: Bangla as spoken in Bangladesh (bn-BD), standard and polite ("আপনি"). One voice for the
  whole video: warm, clear, friendly, like a colleague who sits next to you and shows the screen. Not an advert.
- Calm speed, about 125 to 135 words a minute. A short pause before the name of a button.
- Read the text exactly as written. Say English menu and button names in English, clearly, never translated.
- Say: Omnivo = "অমনিভো". POS = "পি-ও-এস". SKU = "এস-কে-ইউ". BIN = "বিন". VAT = "ভ্যাট".
  PDF = "পি-ডি-এফ". F12 = "এফ টুয়েলভ". Purchase orders, Money receipts, Overview: normal English.

MUSIC
- One soft instrumental track under the whole video: light, positive, modern corporate. Warm piano or
  muted electric piano, soft plucks, light percussion, 90 to 100 BPM, major key. No vocals, no drops, no
  heavy drums, no sad or epic mood.
- Voice always wins: music about 20 dB under the voice. In the short silence between two scenes it may
  rise a little, never suddenly. Fade in 1.5 seconds at the start, fade out 3 seconds at the end.
- Use only royalty-free music licensed for commercial use.
- Sound effect: one very soft click on CLICK scenes, when the voice names the button. None on LOOK scenes.
- Final loudness: -14 LUFS, true peak not above -1 dB.

SUBTITLES
- Make Bangla subtitles from the voice text, word for word, as a separate SRT file (not burned in).

DO NOT
- Do not invent features, numbers, prices, customer names, reviews or logos.
- Do not change the Omnivo logo or name. Do not show any other brand logo of your own.
- Do not write new Bangla or English text inside the pictures.

DELIVER
- MP4, H.264, 1920x1080, 30 fps, at least 12 Mbps, AAC 48 kHz stereo, plus the SRT file.
- YouTube chapters: one per title card.

The scenes follow.
```

## Part 2. Scenes and voice-over

### Intro (0 min 11 s)

```text
SCENE 1 | 11 s | title card
Image: images/slides/01-intro.png
Text on screen: none (the words are in the picture)
Voice: Omnivo-তে স্বাগতম। স্টক, কেনা, বেচা, দোকানের কাউন্টার, অনলাইন শপ আর হিসাব, সব এক জায়গায়। চলুন ধাপে ধাপে দেখি, কোথায় কী আছে।
```

### Start and setup (1 min 4 s)

```text
SCENE 2 | 5 s | title card
Image: images/slides/02-chapter-1.png
Text on screen: none (the words are in the picture)
Voice: প্রথমে দেখব সাইন ইন, আর ব্যবসার প্রাথমিক সেটআপ।

SCENE 3 | 6 s | CLICK "Sign in"
Image: images/slides/03-sign-in.png
Text on screen: Sign in
Voice: ইমেইল আর পাসওয়ার্ড লিখে Sign in বোতামে ক্লিক করুন।

SCENE 4 | 11 s | Home > Overview | CLICK "Stock"
Image: images/slides/04-overview.png
Text on screen: The eight modules are on the left
Voice: এটা Overview। আজকের বিক্রি, লাভ আর ব্যাংকের টাকা এক নজরে। বাঁ পাশে আটটা মডিউল। যেটায় ক্লিক করবেন, পাশে তার মেনু খুলবে।

SCENE 5 | 9 s | Setup > Settings | LOOK AT ""
Image: images/slides/05-company-settings.png
Text on screen: Your company name goes on every invoice
Voice: Setup থেকে Settings-এ যান। কোম্পানির নাম, BIN আর ঠিকানা দিন। এগুলোই আপনার ইনভয়েসে ছাপা হবে।

SCENE 6 | 6 s | Setup > Branches | CLICK "Add branch"
Image: images/slides/06-branches.png
Text on screen: Add your branches
Voice: একাধিক শাখা থাকলে Branches-এ গিয়ে Add branch-এ ক্লিক করুন।

SCENE 7 | 8 s | Setup > Team | CLICK "Invite people"
Image: images/slides/07-team.png
Text on screen: Invite your people
Voice: কর্মীদের যোগ করতে Team খুলে Invite people-এ ক্লিক করুন। তারা ইমেইলে একটা লিংক পাবেন।

SCENE 8 | 9 s | Setup > Roles | CLICK "New role"
Image: images/slides/08-roles.png
Text on screen: Decide who can do what
Voice: কে কী দেখতে বা করতে পারবে, সেটা Roles-এ টিক দিয়ে ঠিক করুন। ক্যাশিয়ার শুধু ক্যাশিয়ারের কাজটুকুই পাবেন।

SCENE 9 | 10 s | Setup > Approval levels | CLICK "Add a level"
Image: images/slides/09-approval-levels.png
Text on screen: Big amounts wait for approval
Voice: বড় অঙ্কের কেনাকাটায় অনুমোদন চান? Approval levels-এ Add a level দিয়ে টাকার সীমা আর দায়িত্বের role বেছে নিন।
```

### Products and stock (1 min 19 s)

```text
SCENE 10 | 4 s | title card
Image: images/slides/10-chapter-2.png
Text on screen: none (the words are in the picture)
Voice: এবার পণ্য আর স্টক।

SCENE 11 | 10 s | Stock > Products | CLICK "Add product"
Image: images/slides/11-products.png
Text on screen: All your products
Voice: Stock থেকে Products-এ যান। সব পণ্যের বিক্রির দাম আর কেনা দাম এখানে। নতুন পণ্যের জন্য Add product-এ ক্লিক করুন।

SCENE 12 | 10 s | Stock > Products | CLICK "Add product"
Image: images/slides/12-new-product.png
Text on screen: Fill the form, then save
Voice: নাম, SKU, বারকোড আর বিক্রির দাম লিখুন। দরকার হলে ব্যাচ বা সিরিয়াল নম্বরও ট্র্যাক করা যায়। তারপর Add product।

SCENE 13 | 10 s | Stock > Products | LOOK AT "Buying price"
Image: images/slides/13-product-page.png
Text on screen: The buying price updates by itself
Voice: পণ্যের পাতায় Buying price দেখুন। মাল কেনার পর এই গড় দাম নিজে থেকেই বদলায়, হাতে লিখতে হয় না।

SCENE 14 | 10 s | Stock > Stock on hand | CLICK "Himalaya neem face wash 150 ml"
Image: images/slides/14-stock-on-hand.png
Text on screen: What you have, in every warehouse
Voice: Stock on hand-এ দেখুন কোন পণ্য কত আছে, আর তার মূল্য কত। বিস্তারিত দেখতে পণ্যের নামে ক্লিক করুন।

SCENE 15 | 9 s | Stock > Stock on hand | LOOK AT "On hand"
Image: images/slides/15-stock-card.png
Text on screen: One product, its full history
Voice: এটা স্টক কার্ড। হাতে আছে ২১৮ পিস। কোন গুদামে, কোন ব্যাচে, আর কবে মেয়াদ শেষ, সব এখানে।

SCENE 16 | 9 s | Stock > Transfers | CLICK "Receive transfer"
Image: images/slides/16-stock-transfer.png
Text on screen: Move stock between branches
Voice: এক শাখা থেকে আরেক শাখায় মাল পাঠাতে Transfers। মাল পৌঁছালে গুনে নিয়ে Receive transfer-এ ক্লিক করুন।

SCENE 17 | 9 s | Stock > Batches and expiry | LOOK AT "23 days left"
Image: images/slides/17-expiry.png
Text on screen: See what expires soon
Voice: Batches and expiry বলে দেয় কোন ব্যাচের মেয়াদ কাছে। এখানে তিনটা ব্যাচের আর তেইশ দিন বাকি।

SCENE 18 | 8 s | Stock > Reorder | LOOK AT "Ispahani Mirzapore tea 400 g"
Image: images/slides/18-reorder.png
Text on screen: Know what to order next
Voice: কোন পণ্য কমে গেছে, আর কত আনতে হবে, সেই তালিকা Reorder-এ তৈরিই থাকে।
```

### Buy (1 min 11 s)

```text
SCENE 19 | 6 s | title card
Image: images/slides/19-chapter-3.png
Text on screen: none (the words are in the picture)
Voice: এখন কেনাকাটার পুরো পথ, চাহিদা থেকে টাকা দেওয়া পর্যন্ত।

SCENE 20 | 9 s | Buy > Suppliers | CLICK "Add supplier"
Image: images/slides/20-suppliers.png
Text on screen: Add a supplier
Voice: Buy থেকে Suppliers-এ যান। নাম, ঠিকানা আর কত দিনে টাকা দেবেন লিখে Add supplier-এ ক্লিক করুন।

SCENE 21 | 9 s | Buy > Requisitions | CLICK "Approve"
Image: images/slides/21-requisition.png
Text on screen: Step 1: the request
Voice: কর্মী কী লাগবে জানিয়ে requisition পাঠান। আপনি দেখে Approve-এ ক্লিক করুন, অথবা কারণ লিখে ফেরত দিন।

SCENE 22 | 9 s | Buy > Purchase orders | CLICK "New purchase order"
Image: images/slides/22-purchase-orders.png
Text on screen: Step 2: the purchase order
Voice: Purchase orders-এ সব অর্ডার আর তাদের অবস্থা দেখা যায়। নতুন অর্ডার দিতে New purchase order।

SCENE 23 | 6 s | Buy > Purchase orders | CLICK "Receive goods"
Image: images/slides/23-purchase-order.png
Text on screen: Step 3: the goods arrive
Voice: মাল এলে সেই অর্ডার খুলে Receive goods-এ ক্লিক করুন।

SCENE 24 | 10 s | Buy > Goods receipts | CLICK "Make bill"
Image: images/slides/24-goods-receipt.png
Text on screen: Step 4: make the bill
Voice: মাল বুঝে নেওয়ার সঙ্গে সঙ্গে স্টক আর হিসাব দুটোই আপডেট হয়। এবার Make bill-এ ক্লিক করে সাপ্লায়ারের বিল তুলুন।

SCENE 25 | 6 s | Buy > Supplier bills | CLICK "Pay bill"
Image: images/slides/25-bill.png
Text on screen: Step 5: pay the bill
Voice: টাকা দেওয়ার সময় বিল খুলে Pay bill-এ ক্লিক করুন।

SCENE 26 | 8 s | Buy > Supplier payments | CLICK "Print"
Image: images/slides/26-supplier-payment.png
Text on screen: The payment voucher
Voice: কোন ব্যাংক থেকে, কোন বিলের টাকা গেল, সব লেখা থাকে। ভাউচার ছাপাতে Print।

SCENE 27 | 8 s | Buy > Approvals | CLICK "PO-2026-27-0009"
Image: images/slides/27-approvals.png
Text on screen: Everything waiting for you
Voice: আপনার সিদ্ধান্তের অপেক্ষায় যা আছে, সব Approvals-এ। নম্বরে ক্লিক করে খুলুন, দেখুন, অনুমোদন দিন।
```

### Sell (1 min 2 s)

```text
SCENE 28 | 4 s | title card
Image: images/slides/28-chapter-4.png
Text on screen: none (the words are in the picture)
Voice: এবার পাইকারি বা বাকিতে বিক্রি।

SCENE 29 | 10 s | Sell > Customers | CLICK "Add customer"
Image: images/slides/29-customers.png
Text on screen: Who owes you, and how much
Voice: Sell থেকে Customers-এ যান। কার কত বাকি, আর বাকির সীমা কত, পাশেই দেখা যায়। নতুন কাস্টমারের জন্য Add customer।

SCENE 30 | 9 s | Sell > Quotations | CLICK "Make order"
Image: images/slides/30-quotation.png
Text on screen: Step 1: the quotation
Voice: আগে দাম জানাতে quotation দিন। কাস্টমার রাজি হলে Make order-এ এক ক্লিকেই সেটা অর্ডার হয়ে যায়।

SCENE 31 | 6 s | Sell > Sales orders | CLICK "New delivery"
Image: images/slides/31-sales-order.png
Text on screen: Step 2: the sales order
Voice: অর্ডার নিশ্চিত হলে মাল পাঠাতে New delivery-তে ক্লিক করুন।

SCENE 32 | 7 s | Sell > Deliveries | CLICK "Make invoice"
Image: images/slides/32-delivery.png
Text on screen: Step 3: the delivery
Voice: চালান পোস্ট হলে স্টক কমে যায়। এরপর Make invoice-এ ক্লিক করুন।

SCENE 33 | 7 s | Sell > Invoices | CLICK "Send"
Image: images/slides/33-invoice.png
Text on screen: Step 4: send the invoice
Voice: ইনভয়েস তৈরি। Send-এ ক্লিক করে PDF নামান, ইমেইল করুন, বা WhatsApp-এ পাঠান।

SCENE 34 | 12 s | Sell > Money receipts | CLICK "Save receipt"
Image: images/slides/34-money-receipt.png
Text on screen: Step 5: take the money
Voice: টাকা পেলে Money receipts-এ যান। কাস্টমার আর টাকার অঙ্ক দিন, Apply oldest first চাপুন, পুরোনো ইনভয়েস আগে শোধ হবে। তারপর Save receipt।

SCENE 35 | 7 s | Sell > Credit notes | CLICK "Send"
Image: images/slides/35-credit-note.png
Text on screen: When goods come back
Voice: মাল ফেরত এলে credit note দিন। কাস্টমারের বাকি থেকে টাকাটা কমে যায়।
```

### The shop counter (POS) (0 min 55 s)

```text
SCENE 36 | 4 s | title card
Image: images/slides/36-chapter-5.png
Text on screen: none (the words are in the picture)
Voice: এবার দোকানের কাউন্টার, মানে POS।

SCENE 37 | 7 s | CLICK "Open shift"
Image: images/slides/37-pos-open-shift.png
Text on screen: Count the cash, open the shift
Voice: দিনের শুরুতে ড্রয়ারের টাকা গুনে লিখুন, তারপর Open shift-এ ক্লিক করুন।

SCENE 38 | 8 s | CLICK "Sprite cold drink 500 ml"
Image: images/slides/38-pos-screen.png
Text on screen: Scan or click the product
Voice: বারকোড স্ক্যান করুন, অথবা পণ্যের ঘরে ক্লিক করুন। পণ্য ডান পাশের কার্টে চলে যাবে।

SCENE 39 | 6 s | CLICK "Pay ৳1,165"
Image: images/slides/39-pos-cart.png
Text on screen: Then press Pay
Voice: কার্ট ঠিক থাকলে Pay-তে ক্লিক করুন, অথবা কিবোর্ডে F12 চাপুন।

SCENE 40 | 9 s | CLICK "Complete sale"
Image: images/slides/40-pos-payment.png
Text on screen: Type what the customer gave
Voice: কাস্টমার কত দিলেন লিখুন। কত ফেরত দিতে হবে, Omnivo নিজেই হিসাব করে। এবার Complete sale।

SCENE 41 | 12 s | CLICK "New sale"
Image: images/slides/41-pos-done.png
Text on screen: It works without internet too
Voice: বিক্রি শেষ। ফেরত দিন ৩৩৫ টাকা। ইন্টারনেট না থাকলেও বিক্রি চলে, লাইন ফিরলে নিজে থেকেই জমা হয়। পরের কাস্টমারের জন্য New sale।

SCENE 42 | 9 s | Sell > POS shifts | LOOK AT "৳20 short"
Image: images/slides/42-pos-shifts.png
Text on screen: See every cash difference
Voice: POS shifts-এ মালিক দেখেন কোন শিফটে টাকা মিলেছে, আর কোনটায় মেলেনি। এই শিফটে ২০ টাকা কম।
```

### The online shop (1 min 58 s)

```text
SCENE 43 | 5 s | title card
Image: images/slides/43-chapter-6.png
Text on screen: none (the words are in the picture)
Voice: একই স্টক দিয়ে চালান নিজের অনলাইন শপ।

SCENE 44 | 14 s | Shop > Shop settings | LOOK AT "Your team calls"
Image: images/slides/44-shop-settings.png
Text on screen: Stop fake orders
Voice: Shop থেকে Shop settings-এ যান। ডেলিভারি চার্জ আর পেমেন্ট এখানে ঠিক হয়। Your team calls বেছে নিলে ফোনে নিশ্চিত না করে অর্ডার প্যাক করা যায় না।

SCENE 45 | 9 s | Shop > Catalog | CLICK "Add to shop"
Image: images/slides/45-shop-catalog.png
Text on screen: Put products in the shop
Voice: Catalog-এ গিয়ে Add to shop-এ ক্লিক করুন। আপনার স্টকের পণ্যই শপে উঠবে, নতুন করে লিখতে হবে না।

SCENE 46 | 9 s | Shop > Catalog | LOOK AT "Buying price and profit"
Image: images/slides/46-shop-listing.png
Text on screen: See the profit before you set a price
Voice: প্রতিটা পণ্যে ছবি আর অফার দিন। পাশে দেখুন কেনা দাম, আর এই দামে বেচলে কত লাভ।

SCENE 47 | 7 s | Shop > Shop appearance | LOOK AT "Brand color"
Image: images/slides/47-shop-appearance.png
Text on screen: Your logo, your colors
Voice: Shop appearance থেকে শপের লোগো, রং আর ব্যানার নিজের মতো সাজান।

SCENE 48 | 7 s | Shop > Shop coupons | CLICK "Add coupon"
Image: images/slides/48-coupons.png
Text on screen: Give a discount code
Voice: ছাড় দিতে চান? Shop coupons-এ Add coupon দিয়ে কোড বানিয়ে ফেলুন।

SCENE 49 | 5 s | CLICK "Shop now"
Image: images/slides/49-shop-home.png
Text on screen: What your customer sees
Voice: আর এটাই আপনার শপ, কাস্টমার যেভাবে দেখেন।

SCENE 50 | 5 s | CLICK "Place Order"
Image: images/slides/50-shop-product.png
Text on screen: The customer picks a product
Voice: কাস্টমার পণ্য খুলে Place Order-এ ক্লিক করেন।

SCENE 51 | 7 s | CLICK "Confirm Order"
Image: images/slides/51-shop-checkout.png
Text on screen: And confirms the order
Voice: নাম, ফোন আর ঠিকানা দিয়ে Confirm Order। অ্যাকাউন্ট খোলার দরকার নেই।

SCENE 52 | 7 s | Shop > Shop orders | CLICK "W-000010"
Image: images/slides/52-shop-orders.png
Text on screen: The order arrives in Omnivo
Voice: অর্ডার সঙ্গে সঙ্গে চলে আসে Shop orders-এ। নম্বরে ক্লিক করে অর্ডার খুলুন।

SCENE 53 | 7 s | Shop > Shop orders | CLICK "Confirmed by phone"
Image: images/slides/53-shop-order-call.png
Text on screen: Step 1: call the customer
Voice: প্রথমে কাস্টমারকে ফোন করুন। তিনি নিশ্চিত করলে Confirmed by phone-এ ক্লিক করুন।

SCENE 54 | 7 s | Shop > Shop orders | CLICK "Mark packed"
Image: images/slides/54-shop-order-pack.png
Text on screen: Step 2: pack
Voice: পণ্য প্যাক করে Mark packed-এ ক্লিক করুন। স্টক নিজে থেকেই কমে যাবে।

SCENE 55 | 5 s | Shop > Shop orders | CLICK "Mark shipped"
Image: images/slides/55-shop-order-ship.png
Text on screen: Step 3: ship
Voice: কুরিয়ার পার্সেল নিয়ে গেলে Mark shipped।

SCENE 56 | 6 s | Shop > Shop orders | CLICK "Mark delivered"
Image: images/slides/56-shop-order-deliver.png
Text on screen: Step 4: delivered
Voice: কাস্টমার হাতে পেলে Mark delivered। ইনভয়েস নিজেই তৈরি হয়ে যায়।

SCENE 57 | 8 s | Shop > Shop orders | LOOK AT "MR-2026-27-0017"
Image: images/slides/57-shop-order-done.png
Text on screen: The cash is recorded
Voice: রাইডার যে টাকা নিয়েছেন, তার money receipt-ও এখানে। কোনো টাকা হিসাবের বাইরে থাকে না।

SCENE 58 | 10 s | Shop > Shop payouts | LOOK AT "Total ৳2,173.00 ৳120.00 ৳2,053.00"
Image: images/slides/58-courier-payout.png
Text on screen: The courier pays your bank
Voice: কুরিয়ার ব্যাংকে টাকা পাঠালে Shop payouts-এ লিখুন। কত তুলেছে, কত চার্জ কেটেছে, আর ব্যাংকে কত এসেছে, পরিষ্কার দেখা যায়।
```

### Accounts and reports (1 min 14 s)

```text
SCENE 59 | 6 s | title card
Image: images/slides/59-chapter-7.png
Text on screen: none (the words are in the picture)
Voice: এবার হিসাব আর রিপোর্ট। এর বেশির ভাগই Omnivo নিজে লেখে।

SCENE 60 | 8 s | Accounts > Chart of accounts | LOOK AT "Current assets"
Image: images/slides/60-chart-of-accounts.png
Text on screen: Your accounts are ready
Voice: Accounts-এ Chart of accounts আগে থেকেই সাজানো। নগদ, ব্যাংক, বিকাশ, সব আলাদা খাতে।

SCENE 61 | 10 s | Accounts > Journal | CLICK "New entry"
Image: images/slides/61-journal.png
Text on screen: The books write themselves
Voice: প্রতিটা বিক্রি, কেনা আর পেমেন্টের জাবেদা নিজে থেকেই Journal-এ ওঠে। ভাড়া বা বেতনের মতো খরচ লিখতে New entry।

SCENE 62 | 10 s | Reports > Profit and loss | CLICK "Export"
Image: images/slides/62-profit-and-loss.png
Text on screen: Are you making a profit?
Voice: Reports থেকে Profit and loss খুলুন। আয়, খরচ আর নিট লাভ এক পাতায়। Export দিয়ে Excel বা PDF নামান।

SCENE 63 | 8 s | Reports > Balance sheet | LOOK AT "Balanced"
Image: images/slides/63-balance-sheet.png
Text on screen: The books always balance
Voice: Balance sheet দেখায় ব্যবসার সম্পদ আর দায়। Balanced লেখা মানে দুই পাশের হিসাব মিলেছে।

SCENE 64 | 7 s | Reports > Sales report | CLICK "Export"
Image: images/slides/64-sales-report.png
Text on screen: Who buys the most?
Voice: Sales report-এ কাস্টমার, পণ্য বা শাখা ধরে বিক্রি আর লাভ দেখুন।

SCENE 65 | 8 s | Reports > VAT report | LOOK AT "Net VAT"
Image: images/slides/65-vat-report.png
Text on screen: Ready for the VAT return
Voice: VAT report-এ মাসের আদায় করা VAT আর দেওয়া VAT পাশাপাশি। রিটার্ন পূরণ করা সহজ।

SCENE 66 | 8 s | Reports > Receivables aging | LOOK AT "Overdue"
Image: images/slides/66-customer-aging.png
Text on screen: Whose payment is late?
Voice: কার টাকা কত দিন বাকি, Receivables aging-এ দেখুন। Overdue মানে সময় পার হয়ে গেছে।

SCENE 67 | 9 s | Reports > Scheduled emails | LOOK AT "Sales report"
Image: images/slides/67-scheduled-reports.png
Text on screen: Reports by email, by themselves
Voice: রিপোর্ট নিজে থেকেই ইমেইলে চান? Scheduled emails তা-ই করে। এই রিপোর্টটা যায় প্রতি রোববার সকাল আটটায়।
```

### Stay in control (0 min 20 s)

```text
SCENE 68 | 3 s | title card
Image: images/slides/68-chapter-8.png
Text on screen: none (the words are in the picture)
Voice: সবশেষে, নিয়ন্ত্রণ।

SCENE 69 | 9 s | Setup > Audit log | LOOK AT "Everything"
Image: images/slides/69-audit-log.png
Text on screen: Who changed what, and when
Voice: কে, কখন, কী বদলেছেন, Audit log-এ সব লেখা থাকে। উপরের তালিকা থেকে বিষয় বেছে নিন।

SCENE 70 | 8 s | Setup > Plan and billing | CLICK "Choose a plan"
Image: images/slides/70-billing.png
Text on screen: Choose your plan
Voice: Plan and billing-এ আপনার প্ল্যান আর ব্যবহার দেখুন। প্ল্যান নিতে Choose a plan।
```

### End card (0 min 13 s)

```text
SCENE 71 | 13 s | title card
Image: images/slides/71-end.png
Text on screen: none (the words are in the picture)
Voice: এই হলো Omnivo। কেনা থেকে বেচা, দোকান থেকে হিসাব, সব এক জায়গায়। চৌদ্দ দিন একদম ফ্রি ব্যবহার করে দেখুন। আজই শুরু করুন omnivosoft ডট com-এ।
```

## Part 3. Prompt for the music only

Use this if your music comes from another tool.

```text
Instrumental background music for a software tutorial, 11 minutes, or a 2 minute loop with no audible seam.
Soft modern corporate, warm and optimistic, 95 BPM, major key. Muted electric piano, light plucked
synth, soft bass, gentle shaker. Even energy from start to end, so a voice can sit on top. No vocals, no
lead melody that pulls attention, no drops, no cymbal crashes, no sudden changes. Clean ending with a
3 second fade.
```

## Part 4. The short cut

For social media or a landing page. Use the same master prompt, add this line at its end, and paste only these
scenes from part 2:

```text
This is the short cut. Use only these scenes, in this order: 1, 3, 4, 11, 22, 23, 24, 31, 32, 33, 34, 38, 39, 40, 41, 45, 49, 52, 61, 62, 71.
```

## Part 5. Check before you publish

- [ ] All 71 scenes are there, in order, and each voice line plays on its own picture.
- [ ] The words and numbers on the screens are sharp and not changed.
- [ ] The orange box and the CLICK or LOOK label are visible in every screen scene.
- [ ] The voice says "অমনিভো" and says the button names in English.
- [ ] You can follow every word with the music on, also on a phone speaker.
- [ ] The subtitles match the voice.

## Good to know

- The company "Shobuj Bazar", its people and its numbers are made up for the demo. The product names and
  photos are real brands. Get their permission, or change those pictures, before you use the video in paid adverts.
- The five steps of a shop order (scenes 53 to 57) show five different orders, each at its own step. So the order number changes from picture to picture.
- Not in the video, because the demo does not have them set up: online payment, booking a courier by itself, the
  Telegram inbox with the AI assistant, and working offline (the voice only says it).
