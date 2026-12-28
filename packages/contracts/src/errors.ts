import { z } from 'zod';

// API যত রকম error পাঠায় (আর ক্লায়েন্ট নিজে যত বানায়) তার পুরো তালিকা। UI-র লেখা থাকে
// i18n-এর errors.*-এ — এখানে নতুন code যোগ করে en.ts-এ অনুবাদ না লিখলে typecheck fail করে
export const ERROR_CODES = [
  // সাধারণ যাচাই: schema নিজে code না দিলে Zod-এর issue থেকে আসে (contractErrorMap)
  'invalid_input',
  'required',
  'too_short',
  'too_long',
  'too_small',
  'too_large',
  // Step 32: more ids, or more new variants, than one bulk call takes
  'too_many',
  'invalid_format',
  'invalid_value',
  // নির্দিষ্ট ফিল্ডের যাচাই
  'company_name_required',
  'full_name_required',
  'email_invalid',
  'email_taken',
  'password_required',
  'password_too_short',
  'password_too_long',
  'slug_too_short',
  'slug_too_long',
  'slug_format',
  'slug_reserved',
  'slug_taken',
  'bin_format',
  'timezone_invalid',
  'branch_code_format',
  'branch_code_taken',
  'branch_name_required',
  'branch_last_active',
  'prefix_format',
  'file_type_not_allowed',
  'file_too_large',
  'role_name_required',
  'role_name_taken',
  'role_required',
  'already_member',
  'already_invited',
  // auth ও অনুমতি
  'invalid_credentials',
  'not_a_member',
  'email_not_verified',
  // Step 31a (P3): a super admin turned the account off. Said only after the right password
  'account_disabled',
  'verification_link_invalid',
  // Step 30: a reset link that is unknown, used or past its hour
  'password_reset_link_invalid',
  'sign_in_required',
  'session_ended',
  'access_revoked',
  'switch_denied',
  'permission_missing',
  'invitation_invalid',
  'cannot_grant',
  'owner_role_locked',
  'last_owner',
  'own_membership',
  'role_in_use',
  // workspace setup (onboarding)
  'setup_started',
  'setup_not_failed',
  // chart of accounts
  'account_code_format',
  'account_code_taken',
  'account_name_required',
  'account_parent_required',
  'account_parent_invalid',
  'account_parent_loop',
  'account_parent_archived',
  'account_locked',
  'account_has_children',
  'account_has_active_children',
  'account_in_use',
  // journal
  'money_format',
  'journal_date_required',
  'journal_account_required',
  'journal_line_amount',
  'journal_lines_too_few',
  'journal_unbalanced',
  'journal_account_invalid',
  'journal_branch_invalid',
  'journal_period_locked',
  'journal_not_draft',
  'journal_not_posted',
  'journal_is_reversal',
  'journal_already_reversed',
  'journal_reversal_date',
  'opening_date_required',
  'opening_account_invalid',
  'opening_account_twice',
  'period_lock_future',
  'base_currency_locked',
  'journal_is_year_close',
  // reports and year-end close
  'report_range_invalid',
  'report_compare_incomplete',
  // Step 21b: a sort the report's group has no column for (quantity outside the product group)
  'report_sort_invalid',
  // Step 21c: scheduled report emails
  'report_schedule_limit',
  'report_schedule_recipients_needed',
  'report_schedule_recipients_too_many',
  'report_schedule_recipient_invalid',
  'report_schedule_no_recipients',
  'year_end_invalid',
  'year_not_ended',
  'year_already_closed',
  'year_not_closed',
  'year_has_drafts',
  'year_nothing_to_close',
  'year_earlier_open',
  'year_later_closed',
  'export_not_ready',
  // units, categories and custom fields (step 12)
  'factor_format',
  'unit_code_format',
  'unit_code_taken',
  'unit_name_required',
  'unit_in_use',
  'category_name_required',
  'category_name_taken',
  'category_parent_invalid',
  'category_parent_loop',
  'category_has_children',
  'category_in_use',
  'custom_field_key_format',
  'custom_field_key_taken',
  'custom_field_label_required',
  'custom_field_option_twice',
  'custom_field_options_required',
  'custom_field_unknown',
  'number_format',
  // products
  'product_code_format',
  'product_code_taken',
  'product_sku_format',
  'product_sku_taken',
  'product_sku_twice',
  'product_name_required',
  'product_unit_required',
  'product_unit_invalid',
  'product_unit_is_base',
  'product_unit_twice',
  'product_unit_in_shop',
  'product_default_unit_invalid',
  'product_factor_standard',
  'product_option_name_required',
  'product_option_values_required',
  'product_option_twice',
  'product_option_value_twice',
  'product_variants_simple',
  'product_variant_values',
  'product_variant_twice',
  'product_variant_last_active',
  'product_variant_unknown',
  'product_variant_in_use',
  'product_pack_barcode_variants',
  'product_pack_price_variants',
  'product_tracking_service',
  'product_expiry_needs_batch',
  'product_category_invalid',
  'product_in_use',
  'barcode_format',
  'barcode_check_digit',
  'barcode_taken',
  'barcode_twice',
  // product imports
  'import_file_type',
  'import_not_uploaded',
  'import_not_pending',
  'import_encoding',
  'import_csv_malformed',
  'import_empty',
  'import_too_many_rows',
  'import_column_missing',
  'import_column_unknown',
  'import_row_conflict',
  'import_unit_unknown',
  'import_category_invalid',
  'import_value_invalid',
  'import_options_without_code',
  // warehouses and stock (step 13)
  'warehouse_code_format',
  'warehouse_code_taken',
  'warehouse_name_required',
  'warehouse_branch_invalid',
  'warehouse_branch_locked',
  'warehouse_has_stock',
  'warehouse_has_transfers',
  'branch_has_warehouses',
  'quantity_format',
  'serial_number_format',
  'stock_date_required',
  'stock_date_future',
  'stock_warehouse_invalid',
  'stock_lines_required',
  'stock_variant_required',
  'stock_variant_invalid',
  'stock_unit_invalid',
  'stock_quantity_decimals',
  'stock_lot_required',
  'stock_expiry_required',
  'stock_batch_dates',
  'stock_batch_required',
  'stock_batch_invalid',
  'stock_batch_expiry_mismatch',
  'stock_serial_count',
  'stock_serial_twice',
  'stock_serial_in_stock',
  'stock_serial_not_here',
  'stock_insufficient',
  'stock_not_draft',
  'adjustment_reason_direction',
  'transfer_same_warehouse',
  'transfer_not_in_transit',
  'transfer_lines_mismatch',
  'transfer_receive_too_many',
  'transfer_receive_date',
  'transfer_serial_not_sent',
  'reorder_level_required',
  'product_base_unit_locked',
  'product_tracking_locked',
  'product_type_locked',
  // stock values and the books (step 14)
  'stock_cost_required',
  'stock_account_missing',
  'stock_account_invalid',
  'stock_account_inventory',
  'journal_account_stock',
  'journal_is_stock',
  'revaluation_no_stock',
  'revaluation_variant_twice',
  'account_used_by_stock',
  // customers, VAT rates and price lists (step 15a)
  'customer_code_format',
  'customer_code_taken',
  'customer_name_required',
  'customer_address_required',
  'customer_billing_twice',
  'customer_group_invalid',
  'customer_in_use',
  'customer_group_name_required',
  'customer_group_name_taken',
  'customer_group_in_use',
  'tax_rate_name_required',
  'tax_rate_name_taken',
  'tax_rate_format',
  'tax_rate_kind_rate',
  'tax_rate_default_archived',
  'tax_rate_default_needed',
  'tax_rate_invalid',
  'price_list_name_required',
  'price_list_name_taken',
  'price_list_invalid',
  'price_list_item_twice',
  'price_list_unit_invalid',
  'journal_party_required',
  'journal_party_not_allowed',
  'journal_party_invalid',
  'opening_balance_twice',
  // quotations, orders and deliveries (step 15b)
  'sales_customer_required',
  'sales_customer_invalid',
  'sales_date_required',
  'sales_lines_required',
  'sales_price_required',
  'sales_discount_too_large',
  'sales_address_invalid',
  'sales_not_draft',
  'sales_item_invalid',
  'quotation_valid_until',
  'quotation_not_open',
  'quotation_not_declined',
  'order_delivery_date',
  'order_not_confirmed',
  'order_has_deliveries',
  'order_nothing_delivered',
  'order_partly_delivered',
  'order_numbered',
  'order_quotation_invalid',
  'delivery_order_invalid',
  'delivery_order_line_required',
  'delivery_order_line_invalid',
  'delivery_over_order',
  // invoices, money receipts and the credit limit (step 15c)
  'sales_branch_invalid',
  'invoice_due_date',
  'invoice_warehouse_required',
  'invoice_line_source',
  'invoice_stock_not_allowed',
  'invoice_delivery_line_invalid',
  'invoice_line_twice',
  'invoice_delivery_line_billed',
  'invoice_order_line_invalid',
  'invoice_order_line_billed',
  'invoice_vat_mixed',
  'order_has_invoices',
  'receipt_amount_required',
  'receipt_account_invalid',
  'receipt_over_allocated',
  'receipt_invoice_invalid',
  'receipt_invoice_twice',
  'receipt_over_invoice',
  'receipt_voided',
  'receipt_void_reason_required',
  'receipt_void_date',
  'credit_limit_exceeded',
  // Cost floor: an order or an invoice with lines below their buying price (plus the lowest
  // margin), and the override without sales.cost.override
  'sales_below_cost',
  'cost_override_forbidden',
  'credit_override_forbidden',
  'journal_is_sales',
  'account_money_type',
  // sales returns, credit notes and refunds (step 15d)
  'return_delivery_line_invalid',
  'return_line_twice',
  'return_batch_not_allowed',
  'return_serial_invalid',
  'return_over_delivered',
  'return_cost_unknown',
  'credit_note_invoice_required',
  'credit_note_invoice_invalid',
  'credit_note_date',
  'credit_note_line_invalid',
  'credit_note_over_quantity',
  'credit_note_over_line',
  'credit_note_return_invalid',
  'credit_note_return_twice',
  'credit_note_over_return',
  'credit_note_not_posted',
  'credit_note_amount_required',
  'credit_note_allocation_invalid',
  'credit_note_invoice_twice',
  'credit_note_over_allocated',
  'credit_note_over_invoice',
  'refund_amount_required',
  'refund_account_invalid',
  'refund_source',
  'refund_source_invalid',
  'refund_over_source',
  'refund_voided',
  'receipt_has_refunds',
  'sales_account_invalid',
  'account_used_by_sales',
  // Step 16: documents sent to customers. A draft (no number yet) or a voided receipt is not sent.
  'document_not_issued',
  'email_to_required',
  'email_too_many',
  'email_subject_required',
  // The public page behind a share link: an unknown, expired or turned-off link all look the same
  'share_link_not_found',
  // Step 17a: suppliers, approvals and purchase requisitions
  'supplier_code_format',
  'supplier_code_taken',
  'supplier_name_required',
  'supplier_group_invalid',
  'supplier_in_use',
  'supplier_group_name_required',
  'supplier_group_name_taken',
  'supplier_group_in_use',
  'supplier_bank_name_required',
  'supplier_account_name_required',
  'bank_account_number_format',
  'routing_number_format',
  // "Make supplier too" on a party that already is one (or "Make customer too" on a customer)
  'party_role_exists',
  'approval_level_order',
  'approval_role_twice',
  'approval_role_invalid',
  'approval_not_pending',
  'approval_not_allowed',
  'approval_own_document',
  'approval_comment_required',
  'purchase_warehouse_required',
  'purchase_warehouse_invalid',
  'purchase_date_required',
  'purchase_lines_required',
  'purchase_item_invalid',
  'purchase_not_draft',
  'purchase_was_submitted',
  'purchase_cannot_reopen',
  'purchase_cannot_cancel',
  'requisition_needed_by',
  'requisition_cost_required',
  // Step 17b: purchase orders and goods receipts. The purchase_* codes of 17a (purchase_not_draft,
  // purchase_was_submitted, purchase_cannot_reopen, purchase_cannot_cancel) serve the order too.
  'purchase_supplier_required',
  'purchase_supplier_invalid',
  'purchase_expected_date',
  'purchase_requisition_line_invalid',
  'purchase_requisition_line_twice',
  // Cancel refused because a later document uses it (an order buys for the requisition, a goods
  // receipt brought some of the order in), and close refused because nothing does yet
  'purchase_close_instead',
  'purchase_cancel_instead',
  // Cancel refused on a draft order nobody submitted: it has no number, so it is deleted
  'purchase_delete_instead',
  // Reopen or cancel refused while a draft goods receipt points at the order: delete it first
  'purchase_receipt_draft',
  // Close, receive or post against a document that is no longer approved: a requisition or an
  // order someone reopened, closed or cancelled while the page was open
  'purchase_not_approved',
  'grn_order_invalid',
  'grn_order_line_invalid',
  'grn_over_order',
  'grn_line_empty',
  'grn_rejection_reason',
  'over_receipt_percent_format',
  'min_margin_percent_format',
  // Step 17c: supplier bills and supplier payments. The purchase_* codes of 17a and 17b
  // (purchase_not_draft, purchase_was_submitted, purchase_cannot_reopen, purchase_cannot_cancel,
  // purchase_delete_instead) serve them too.
  'purchase_branch_invalid',
  'purchase_account_invalid',
  // Archive or delete refused: the account is chosen in Settings → Purchase
  'account_used_by_purchase',
  // Reopen or cancel refused while a bill that is not cancelled bills a service on the order
  'purchase_order_billed',
  'bill_supplier_number_required',
  // The supplier already has a bill with this number that is not cancelled
  'bill_supplier_number_taken',
  'bill_due_date',
  'bill_mushak_number_required',
  'bill_line_source',
  'bill_stock_not_allowed',
  'bill_account_required',
  'bill_account_not_allowed',
  'bill_account_invalid',
  'bill_receipt_line_invalid',
  // Another bill bills it already, or it is not the whole line
  'bill_receipt_line_billed',
  'bill_receipt_line_quantity',
  'bill_order_line_invalid',
  'bill_order_line_billed',
  'bill_line_twice',
  'bill_vat_mixed',
  'bill_warehouse_required',
  'bill_expense_description_required',
  'bill_expense_amount_required',
  'payment_amount_required',
  'payment_account_invalid',
  'payment_bank_account_invalid',
  'payment_order_invalid',
  'payment_bill_invalid',
  'payment_bill_twice',
  'payment_over_allocated',
  'payment_over_bill',
  // Applying or voiding needs a posted payment
  'payment_not_posted',
  'payment_void_reason_required',
  'payment_void_date',
  // Step 17d: purchase returns, debit notes and supplier refunds
  'purchase_return_receipt_line_invalid',
  'purchase_return_line_twice',
  'purchase_return_batch_not_allowed',
  'purchase_return_serial_invalid',
  // More than the receipt line accepted, less what earlier returns sent back
  'purchase_return_over_received',
  'purchase_return_cost_unknown',
  'debit_note_bill_invalid',
  'debit_note_date',
  // A debit note with a bill names that bill's lines; one without a bill names returned goods
  'debit_note_line_invalid',
  'debit_note_return_required',
  'debit_note_tax_rate_not_allowed',
  'debit_note_expense_invalid',
  'debit_note_expense_twice',
  'debit_note_over_quantity',
  'debit_note_over_line',
  'debit_note_return_invalid',
  'debit_note_return_twice',
  'debit_note_over_return',
  'debit_note_supplier_credit_required',
  'debit_note_not_posted',
  'debit_note_amount_required',
  'debit_note_allocation_invalid',
  'debit_note_bill_twice',
  'debit_note_over_allocated',
  'debit_note_over_bill',
  'supplier_refund_amount_required',
  'supplier_refund_account_invalid',
  'supplier_refund_source',
  'supplier_refund_source_invalid',
  'supplier_refund_over_source',
  'supplier_refund_voided',
  // Void refused while a supplier refund paid back some of the payment's advance
  'payment_has_refunds',
  'journal_is_purchase',
  // Step 20b: a POS shift's entry (an opening or closing difference, a pay in or out) is put right
  // by the next count or by a movement the other way, never by a reversal
  'journal_is_pos',
  // Step 18a: devices and the sync. device_not_found also answers another person's device: the
  // app then registers this browser again.
  'device_id_invalid',
  'device_name_required',
  'device_branch_invalid',
  'device_not_found',
  'device_revoked',
  // The app was built for another version of the sync (SYNC_PROTOCOL): reload it
  'sync_protocol_mismatch',
  // Step 18b: a command from a device. An id the device made (a customer, an address, an order) is
  // already used by something else; a command type this server does not run; the customer a
  // change is for was deleted, or is no longer a customer.
  'sync_id_taken',
  'sync_command_invalid',
  'sync_customer_gone',
  // Step 18c: a branch is archived only when no active device is in it. Move or revoke them
  // first: a device's next pull would otherwise copy a branch that is gone.
  'branch_has_devices',
  // Step 20a: POS registers. A register's code is part of every receipt number, so it is checked
  // like a number series' prefix.
  'pos_register_code_format',
  'pos_register_code_taken',
  'pos_register_name_required',
  'pos_register_warehouse_invalid',
  'pos_register_cash_required',
  // A payment method's account is not an active money account (accounts.ts → moneyAccountIds)
  'pos_register_account_invalid',
  'pos_discount_limit_format',
  // Another device holds the register (claim, archive); it is archived; it is in another branch
  // than the device; the device already holds another register (it lets go of that one first);
  // the device lets go of a register it does not hold
  'pos_register_in_use',
  'pos_register_archived',
  'pos_register_branch',
  'pos_device_has_register',
  'pos_register_not_held',
  // A POS sale (the device's schema, and the server again when the command arrives)
  'pos_payments_required',
  'pos_payment_amount_required',
  'pos_payment_short',
  'pos_change_not_cash',
  // The register no longer has an account for a method the sale was paid by: someone with
  // pos.register.manage sets one, then the cashier sends the sale again from the Sync page
  'pos_method_not_set',
  // Another sale of the register already has this number: a bug, never a cashier's mistake
  'pos_number_taken',
  // Step 20b: shifts. The register's over/short account is not chosen, or is not an active income
  // or expense account; the bell's limit is not whole taka
  'pos_over_short_required',
  'pos_over_short_invalid',
  'pos_variance_alert_format',
  // A pay in / pay out reason: no name, a name another reason has, an account it cannot use
  'pos_reason_name_required',
  'pos_reason_name_taken',
  'pos_reason_account_invalid',
  // The cashier's forms on the device: no reason picked, no amount, an empty count box, a total
  // that is not what the notes add up to, a pay out of more than the drawer should hold, and a
  // first shift's float with no reason
  'pos_reason_required',
  'pos_cash_amount_required',
  'pos_count_required',
  'pos_count_total_mismatch',
  'pos_pay_out_too_large',
  'pos_float_reason_required',
  // The register's shift is still open: its device does not let go of it, does not move to
  // another branch, and its person does not sign out, until it is closed
  'pos_shift_still_open',
  // A manager closes a shift that is closed already
  'pos_shift_closed',
  // Bugs, never a cashier's mistake: a shift opened while the server still has the register's
  // last one open, and a sale, movement or close for a shift the server does not know
  'pos_shift_already_open',
  'pos_shift_unknown',
  // Step 20c: returns. A register's return window is not a whole number of days up to 365; its
  // exchange account is not an active liability account that is not a group
  'pos_return_days_format',
  'pos_exchange_account_invalid',
  // The cashier's return screen: no receipt with this number (offline: not on this device), a sale
  // older than the register's window, a sale with nothing left to return, more of a line than is
  // left, nothing ticked, a refund box left empty, refunds that do not add up to the return's total
  'pos_return_sale_not_found',
  'pos_return_too_old',
  'pos_return_nothing_left',
  'pos_return_quantity_too_large',
  'pos_return_lines_required',
  'pos_refund_amount_required',
  'pos_refund_mismatch',
  // The register has no exchange account (any more): someone with pos.register.manage sets one,
  // then the cashier sends the return again from the Sync page, like pos_method_not_set
  'pos_exchange_not_set',
  // Bugs, never a cashier's mistake: an exchange that does not match its return (another amount, a
  // return used twice, another register's), a sale's exchange for a return the server does not
  // have, a return number already taken, a sale line twice, a line or a serial number that is not
  // the sale's
  'pos_exchange_invalid',
  'pos_return_unknown',
  'pos_return_number_taken',
  'pos_return_line_twice',
  'pos_return_line_unknown',
  'pos_return_serial_invalid',
  // HTTP ও সার্ভার
  'invalid_cursor',
  'version_conflict',
  'upload_incomplete',
  'attachment_not_ready',
  'malformed_request',
  'not_found',
  'request_failed',
  'internal_error',
  // শুধু ক্লায়েন্ট বানায়, সার্ভার কখনো পাঠায় না
  'network_error',
  'unexpected_response',
  'unknown_error',
  // Step 19b: the device PIN form's own rules. The PIN never leaves the device, so only the app's
  // schema sends these
  'pin_format',
  'pin_too_easy',
  'pin_mismatch',
  // Step 30: the new password's "Type it again" box. Only the reset page checks it: the second box
  // never reaches the API
  'password_mismatch',
  // Step 26c: the shop's checkout. The form's own rules (a coupon with other characters, a phone
  // that is not a Bangladeshi mobile, an address too short for a courier, the terms not ticked, a
  // code that is not six digits) and what a coupon can answer in the quote
  'shop_coupon_format',
  'shop_coupon_unknown',
  'shop_coupon_expired',
  'shop_coupon_minimum',
  'shop_phone_format',
  'shop_address_too_short',
  'shop_terms_required',
  'shop_code_format',
  // Confirm Order refused: the cart is empty, the zone or the payment method is not offered (any
  // more), the order is under the shop's minimum, or its total is not the one the shopper saw
  // (a price, the stock or the coupon changed: the checkout prices the cart again)
  'shop_cart_empty',
  'shop_zone_unknown',
  'shop_payment_unavailable',
  'shop_order_below_minimum',
  'shop_order_changed',
  // The phone code: wrong (the problem says how many tries are left), too many wrong ones (the
  // order is dropped and the shopper starts again), asked again too soon, or no order waits for a
  // code in this browser (the cookie is gone, or it was confirmed already)
  'shop_code_wrong',
  'shop_code_too_many',
  'shop_code_resend_wait',
  'shop_code_no_order',
  // Step 27a: the API's own limits. Too many orders from one phone or one connection in an hour
  // (params.minutes says how long to wait); a code typed after its 10 minutes (the shopper asks for
  // a new one); all three codes of an order sent already (the shopper places the order again)
  'shop_order_limit',
  'shop_code_expired',
  'shop_code_sends_used',
  // Step 29d: the delivery slot. The zone has slots and none was picked, the slot picked is past
  // its cut-off (or no longer offered), every place in it is taken
  'shop_slot_required',
  'shop_slot_closed',
  'shop_slot_full',
  // Step 26e: the /track form. An order number in another shape, no order with this number and
  // phone (one code for both: the form never says which of the two is wrong), and too many tries
  // from one connection (the problem's params.minutes says how long to wait)
  'shop_order_no_format',
  'shop_track_not_found',
  'shop_track_too_many',
  // Step 35a: a shopper's account. The shop has no accounts (its owner's switch is off); the sign-in
  // ended or never was; too many codes asked for (params.minutes); a code that is not six digits; a
  // wrong code (params.triesLeft); a code that is used up, too old or was never sent to this
  // browser; five addresses saved already; an order that is in another account
  'shop_accounts_off',
  'shop_account_signed_out',
  'shop_account_code_limit',
  'shop_account_code_format',
  'shop_account_code_wrong',
  'shop_account_code_ended',
  'shop_account_addresses_full',
  'shop_account_order_taken',
  // Step 26f: the public API's address is not a shop (no storefront has this domain, or its
  // workspace has turned the shop off), and a listing's sale as the ERP's form sends it: a
  // percent that is not a whole 1 to 99, an amount of zero, an end not after its start
  'storefront_not_found',
  // Step 27a: a call to a shop-server route without the shop server's key (SHOP_KEY_HEADER), or
  // with a wrong one. 401: no shopper ever sees it, only a misconfigured shop server or a stranger
  'storefront_shop_key_invalid',
  'storefront_sale_percent',
  'storefront_sale_zero',
  'storefront_sale_dates',
  // Step 26g: the Storefront screens. The shop's address and its links
  'storefront_subdomain_format',
  'storefront_subdomain_reserved',
  'storefront_subdomain_taken',
  'storefront_link_https',
  'storefront_slug_format',
  'storefront_slug_required',
  'storefront_slug_taken',
  // The settings: a zone named twice, no way to pay, a warehouse that is not this workspace's
  // active one, saving the settings before the first save (or twice the first one), and "Open the
  // shop" before the checklist is done (params say nothing: the page shows the checklist)
  'storefront_zone_name_taken',
  'storefront_payment_required',
  // Step 29d: a slot that ends before it starts, one with no zone ticked, one with a zone that is
  // not saved (a zone added in the same save has no id yet)
  'storefront_slot_times',
  'storefront_slot_zone_required',
  'storefront_slot_zone_unknown',
  'storefront_warehouse_invalid',
  'storefront_not_set_up',
  'storefront_set_up_already',
  'storefront_launch_not_ready',
  // The categories (the rest reuse the product categories' words: category_name_taken,
  // category_parent_invalid, category_parent_loop, category_has_children)
  'storefront_category_in_use',
  'storefront_category_invalid',
  // The listings: a variant listed already or archived, publishing without a photo or a price, a
  // sale that takes nothing off the regular price
  'storefront_variant_listed',
  'storefront_pack_invalid',
  'storefront_variant_archived',
  'storefront_listing_needs_photo',
  'storefront_listing_no_price',
  'storefront_sale_not_lower',
  // The photos: one twice on a listing, one that is not ready (or not this workspace's), a file
  // over 8 MB, and the image job's three refusals (STOREFRONT_IMAGE_FAILURES)
  'storefront_image_twice',
  'storefront_image_not_ready',
  'storefront_image_file_too_large',
  'storefront_image_unreadable',
  'storefront_image_too_small',
  'storefront_image_too_many_pixels',
  // Step 26h: Appearance and the text pages. A category slug the shop keeps for itself (/c/all), a
  // color that is not #rrggbb, a banner link that is neither a path nor an https address
  'storefront_slug_reserved',
  'storefront_color_format',
  'storefront_link_format',
  // The contrast checks (decision 3): the brand color on cream, the accent next to the brand, the
  // hero's button text on its button, the white headline on the hero's panel. Field errors carry
  // no params, so the words say the minimum; the form shows the ratio itself next to the boxes
  'storefront_brand_contrast',
  'storefront_accent_contrast',
  'storefront_button_contrast',
  'storefront_panel_contrast',
  // Step 29b: a tile's words on its color (4.5:1), the hero's highlight on its panel (3:1, large
  // text), and a highlight that is not a part of the headline it colors
  'storefront_tile_contrast',
  'storefront_highlight_contrast',
  'storefront_highlight_not_in_headline',
  // The limits (decision 6): six picture banners, eight collections, twelve blocks on the page.
  // Step 29b: four tiles
  'storefront_banners_full',
  'storefront_collections_full',
  'storefront_home_full',
  'storefront_tiles_full',
  // Step 29e: choosing a design. An id this API does not know (an old or a new tab), and a
  // design that is not the shop's own template (step 42)
  'storefront_design_unknown',
  'storefront_design_not_granted',
  // A design preview token that is wrong, ended (SHOP_DESIGN_PREVIEW_MINUTES) or for another shop.
  // The shop's server drops its cookie and shows the shop as it is
  'shop_preview_invalid',
  // Decision F3: an order route called with a preview token. A real order from a preview would
  // send a real SMS and hold real stock
  'shop_preview_no_orders',
  // Step 29f: a shop's own domain. Not a host name (storefront-domain.ts); one of ours (under the
  // shops' base domain, or the platform's own zone); another workspace's; the shop has one already
  // (remove it first); the shop has none (check or remove after another tab removed it); and the
  // API without Cloudflare for SaaS (503, the card says it is not available)
  'storefront_domain_format',
  'storefront_domain_ours',
  'storefront_domain_taken',
  'storefront_domain_exists',
  'storefront_domain_missing',
  'storefront_domains_off',
  // A collection with no listing, one listing twice in it, or one that is not this workspace's
  'storefront_collection_empty',
  'storefront_listing_twice',
  'storefront_listing_invalid',
  // A text page saved with no section (Delete is the way to take a page out of the shop)
  'storefront_page_empty',
  // Step 27b: the shop's orders in the ERP. A move the order's status does not take (Shipped on a
  // new order, Cancel after it shipped), Packed before the sales order exists, a line of the order
  // missing from Packed (or one it does not have, or one twice), picks that do not add up to the
  // line's quantity
  'storefront_order_step_invalid',
  'storefront_order_no_sales_order',
  // Step 34a: packing (or making the sales order of) an order nobody has called about yet
  'storefront_order_call_first',
  'storefront_order_line_missing',
  'storefront_order_line_twice',
  'storefront_order_pick_total',
  // The delivery charge's product in the shop's settings: not an active service of this
  // workspace, or emptied after the first order made it (decision 4)
  'storefront_delivery_product_invalid',
  'storefront_delivery_product_required',
  // Step 27c: coupons. In the shop: a code every allowed order has taken already (the quote's
  // refusal), and a once-per-phone code this mobile number has used on another order (Confirm
  // Order's refusal: the quote does not know the phone yet). In the ERP's form: a code another
  // coupon of the workspace has (archived ones too), a code changed after an order had it, a last
  // day before the first, "up to" on an amount coupon, a number of uses that is not 1 to 1,000,000
  'shop_coupon_used_up',
  'shop_coupon_used_by_phone',
  'storefront_coupon_code_taken',
  'storefront_coupon_code_locked',
  'storefront_coupon_dates',
  'storefront_coupon_up_to',
  'storefront_coupon_limit_format',
  // Step 27d: paying online. In the shop: no online order waits for its payment in this browser
  // (dropped after its hour, or the cookie is gone), all three tries of an order used, and "Try
  // again" or "Pay on delivery" on an order that is paid already or moved to cash on delivery
  'shop_payment_no_order',
  'shop_payment_tries_used',
  'shop_payment_settled',
  // In the ERP's Payment card: a store id with other characters, the first save without a
  // password, a money account that does not hold money (or is not this workspace's active one), a
  // fee account that is not an active expense account, a second first save, a change or a test
  // before the first save; and "Pay online" ticked in the shop's settings while the gateway is not
  // saved or one of its accounts no longer fits
  'storefront_gateway_store_id_format',
  'storefront_gateway_password_required',
  'storefront_gateway_money_account_invalid',
  'storefront_gateway_fee_account_invalid',
  'storefront_gateway_set_up_already',
  'storefront_gateway_not_set_up',
  'storefront_online_not_ready',
  // Step 34a: the SMS code picked where the SMS do not reach a phone yet
  'storefront_sms_code_not_ready',
  // Step 27d.3: the server has no CREDENTIALS_KEY, so it cannot seal a gateway password (or open
  // one). Said on the Payment card instead of failing with a 500
  'storefront_gateway_key_missing',
  // Step 27d.4: a delete refused because the account is chosen on the shop's Payment card (the
  // money or the fee account). Archiving it is allowed: Pay online then leaves the checkout
  'account_used_by_shop',
  // Step 28a: couriers. On the Shop couriers page: a key with other characters, the first save of
  // an API account without both keys, a manual account with no courier picked, and the server with
  // no CREDENTIALS_KEY (the same key the payment gateway's password is sealed with)
  'courier_key_format',
  'courier_key_required',
  'courier_pick_one',
  'courier_key_missing',
  // The default or a Packed booking with a manual or archived account (a manual parcel has no code
  // yet at Packed), a change to an archived account, and an account of another provider in a save
  // (the provider never changes)
  'courier_account_not_bookable',
  'courier_account_archived',
  'courier_provider_fixed',
  // Book courier: no account picked, a manual parcel without its tracking code or with other
  // characters in it, an order that is not packed (or is shipped already), an order with a parcel
  // on its way, and Book again on a parcel that did not fail
  'courier_pick_account',
  'courier_tracking_code_required',
  'courier_tracking_code_format',
  'storefront_order_not_bookable',
  'storefront_order_has_parcel',
  'storefront_shipment_not_failed',
  // Cancel after the courier picked the parcel up: it comes back as a return (step 28b)
  'storefront_order_parcel_on_its_way',
  // 28a.3: cancel while the worker is still booking the parcel. The booking ends booked or failed
  // within about 15 minutes (decision 4); cancelling in between could leave a parcel at the
  // courier for an order that no longer exists
  'storefront_order_parcel_booking',
  // Why a booking failed, kept on the parcel and shown with Book again (decision 4): the courier
  // refused the keys (the tenant's account, not our bug, §14.6 rule 5), refused the parcel itself
  // (its own words in errorDetail: "Invalid phone number"), or never answered in time
  'courier_rejected_keys',
  'courier_rejected_parcel',
  'courier_unreachable',
  // 28a.3: the courier has a parcel with this order's number already (an earlier call reached it
  // and its answer was lost), but its answer does not say the tracking code (Steadfast's
  // status_by_invoice). The parcel is found on the courier's panel
  'courier_invoice_taken',
  // The courier's webhook with no token or the wrong one, or for an account that is not an API
  // account of this provider. A 401, so the courier's panel shows that something is wrong
  'courier_webhook_token_invalid',
  // Step 28b: the courier's COD money. On the courier account: a COD account that is not an active
  // account holding money (or is a group), and a charge account that is not an active expense
  // account (or is a group)
  'courier_cod_account_invalid',
  'courier_charge_account_invalid',
  // At Delivered: more than the parcel's codAmount typed as collected (the courier was told to
  // collect that much, never more), and, for a partial delivery, nothing typed and nothing said by
  // the courier while a COD receipt is to be made (codAmount would be the wrong amount: the
  // shopper kept only part)
  'storefront_order_collected_over',
  'storefront_order_collected_required',
  // "Record what came back" with nothing ticked (that is Mark delivered) or with every piece
  // ticked (that is Receive the return)
  'storefront_order_return_nothing',
  'storefront_order_return_everything',
  // "Make the receipt" on a parcel whose COD receipt did not fail
  'storefront_cod_receipt_not_failed',
  // Step 39: the Steadfast phone check. On the courier account: a panel email with no password or
  // the other way round. On the order page: the panel refused the saved sign-in (or this server
  // cannot open it), the panel answered in a shape we can't read (its page changed), the panel did
  // not answer, and the workspace's hourly limit of checks (P6)
  'courier_panel_login_half',
  'courier_panel_login_failed',
  'courier_panel_unreadable',
  'courier_panel_unreachable',
  'courier_history_limit',
  // Step 44a: the chat inbox. On the Telegram card: a token with a wrong shape, one Telegram does
  // not know, Telegram not answering, a bot another workspace has, a second bot here, and a server
  // without CREDENTIALS_KEY
  'chat_token_format',
  // The other way round: a token typed into the greeting, which every new customer would get
  'chat_greeting_token',
  // Step 44b: the same in the AI's notes
  'chat_notes_token',
  'chat_token_rejected',
  'chat_provider_unreachable',
  'chat_bot_taken',
  'chat_channel_exists',
  'chat_key_missing',
  // Why a message did not go (CHAT_SEND_ERRORS), and a Send again on one that did not fail
  'chat_blocked',
  'chat_channel_off',
  'chat_send_failed',
  'chat_send_refused',
  'chat_send_unsure',
  'chat_not_failed',
  // Step 44b: turning the AI on: this server has no key for it, or the shop is not open yet
  'chat_assistant_off',
  'chat_assistant_shop_closed',
  // The webhook without its secret, with a wrong one, or for a channel we do not have
  'chat_webhook_token_invalid',
  // Step 28c: the courier's payout. No courier account picked; a bank account that is not an
  // active account holding money (or is a group, or is the courier's own COD account); no line, or
  // more than MAX_PAYOUT_LINES; one parcel on two lines
  'payout_pick_account',
  'payout_bank_account_invalid',
  'payout_lines_required',
  'payout_too_many_lines',
  'payout_line_twice',
  // A line's charge box left empty
  'payout_charge_required',
  // The courier account has no COD account (it has nothing to pay out), or the payout has charges
  // and the account has no charges account
  'payout_account_no_cod',
  'payout_account_no_charges',
  // A parcel that this payout cannot take: another account's, still on its way, without a posted
  // COD receipt in the COD account, or already in a posted payout (also a race: another payout
  // took it a moment ago). The form reloads its parcels
  'payout_parcel_unavailable',
  // A charge line (no cash) with a charge of zero: it would pay nothing and take nothing
  'payout_charge_line_zero',
  // The charges are more than what the riders collected on its lines: the bank would pay the
  // courier. Add the payout's delivered parcels too
  'payout_below_zero',
  // Dated before one of its COD receipts: the money was not in the courier's account yet
  'payout_date_before_receipt',
  // The CSV: empty or not a CSV, over MAX_PAYOUT_CSV_CHARS, over MAX_PAYOUT_CSV_ROWS rows, and a
  // mapping box left empty
  'payout_csv_unreadable',
  'payout_csv_too_big',
  'payout_csv_too_many_rows',
  'payout_csv_column_required',
  // A payout's entry is undone by voiding the payout on its own page, so its parcels are freed too
  'journal_is_payout',
  // Step 28c.3: a voided payout can't be voided again (a second tab's click), and a COD receipt
  // that a posted payout paid out can't be voided (0083's receipts_paid_out): the payout took its
  // money out of the COD account already, so the payout is voided first
  'payout_voided',
  'receipt_paid_out',
  // Step 23: the platform's plans (plans.ts). An English name, audience, bullet or badge left empty
  'plan_text_required',
  'plan_code_format',
  'plan_code_taken',
  // A release has had the product: links and (from step 24) subscriptions name its code
  'plan_code_locked',
  // Neither interval has a price, on a product that is not "Talk to us"
  'plan_price_required',
  // A price on a "Talk to us" product: the card would say both
  'plan_price_not_allowed',
  'plan_entitlement_twice',
  // A number on a flag (POS: 5)
  'plan_flag_limit',
  // MAX_PLAN_PRODUCTS already, archived ones included
  'plan_too_many',
  // An archived product is changed or moved, or one that is not archived is restored
  'plan_archived',
  'plan_not_archived',
  // Move up on the first product, or down on the last
  'plan_move_edge',
  // Someone published while this person looked at the draft: they reload and look again
  'plan_release_conflict',
  // Publishing would change nothing on the website
  'plan_release_unchanged',
  // A preview token that is wrong, or more than PLAN_PREVIEW_MINUTES old
  'plan_preview_invalid',
  // A staff route with no staff token (a member's token, or none), and a staff member whose role
  // lacks the route's staff permission. Not permission_missing: its words send a member to the
  // workspace's owner, and no workspace owner grants a staff role
  'staff_only',
  'staff_permission_missing',
  // Step 23b: the staff sign-in (staff.ts). A wrong password, or a right one of someone not on the
  // team, is invalid_credentials like a member's: the console never says that an ERP account's
  // password was right. A code that is not 6 digits, a recovery code that is not 12 characters
  'two_step_code_format',
  'recovery_code_format',
  // A wrong code for this sign-in (params.triesLeft); at 0 the sign-in ends (the next one below)
  'two_step_code_wrong',
  'recovery_code_wrong',
  // The half-done sign-in is gone: its minutes ran out, its tries ran out, or it was used
  'staff_challenge_ended',
  // Too many wrong passwords or codes for this email or from this address (params.minutes)
  'staff_sign_in_too_many',
  // The server has no ADMIN_ORIGIN or no CREDENTIALS_KEY, so nobody can sign in to the console
  'admin_console_off',
  // A staff sign-in route called from another page than the console (another tenant's shop is
  // the same site, so the cookie's SameSite alone can't tell)
  'staff_origin_refused',
  // The team page: a super admin changes, resets or removes their own account; the last super
  // admin would go; the person is not on the team (any more)
  'staff_self',
  'staff_last_super_admin',
  'staff_not_found',
  // Step 24 (gating.ts). The plan has no such flag on (403, params.feature); a limit is used up
  // (403, params.limit and params.key); the workspace's plan and its grace ended (423)
  'plan_feature_missing',
  'plan_limit_reached',
  'workspace_read_only',
  // Step 24a.3: the shop's checkout, while the workspace is read only or its plan has no online
  // shop (422; the shop's own routes know only their few statuses). Browsing still works
  'shop_not_taking_orders',
  // Step 24b: paying for the plan. The server has no BILLING_STORE_* (503); the plan, an add-on or
  // its price for that interval is not in the newest release, or is "contact sales" (422); an
  // add-on on a ৳0 plan, which never ends, so its add-on would have no end either (422)
  'billing_payments_off',
  'billing_plan_unavailable',
  'billing_addons_free_plan',
  // The same add-on twice in the list (a field error)
  'billing_addon_twice',
  // A paid period already waits to start (409, B3); the choice is what the workspace has (409);
  // the total changed since the quote (409): the page asks for a new quote and shows it
  'billing_period_ahead',
  'billing_nothing_to_buy',
  'billing_quote_changed',
  // The platform's coupons (BILLING_COUPON_PROBLEMS): the code's shape, no such code (or archived),
  // before its first day or after its last, every use taken, not for this plan, the workspace had
  // its first payment or its months already, an add-on top-up
  'billing_coupon_format',
  'billing_coupon_unknown',
  'billing_coupon_not_active',
  'billing_coupon_used_up',
  'billing_coupon_not_for_plan',
  'billing_coupon_used_before',
  'billing_coupon_not_for_addons',
  // Step 24d: the Admin console (console.ts). More days: not 1 to 30, a reason too short to say
  // anything; not a trial, not in its grace, or a paid period waits to start when the days end
  // (409)
  'console_extend_days',
  'console_reason_short',
  'console_not_in_trial',
  'console_not_in_grace',
  'console_period_waiting',
  // A bank transfer: a price that is not taka above 0; a "Talk to us" plan without the agreed
  // price, or a price typed for a plan that has its own (422); the day the money came is after
  // today or more than 90 days ago (422, params.days); a total of ৳0, which needs no transfer
  'console_custom_price_format',
  'console_custom_price_required',
  'console_custom_price_not_allowed',
  'console_received_on_range',
  'console_bank_transfer_zero',
  // A "to" day before the "from" day of a filter
  'console_dates_order',
  // Step 31a: People. A team member's account (P7), a turned-off account, an email confirmed
  // already, no link to send (an invited member), and the person's own link limits (P10, 429)
  'console_person_is_staff',
  'console_person_disabled',
  'console_email_confirmed',
  'console_no_email_link',
  'console_link_limit',
  // Step 31b: the person or the workspace can't be deleted now (409; the dialog reads the blockers
  // again from GET …/deletion), and the email typed in the dialog is not theirs (422, under the box)
  'console_person_not_deletable',
  'console_delete_email_mismatch',
  // The platform's coupons in the console: a percent that is not a whole 1 to 100, an amount that
  // is not taka above 0, months that are not 1 to 36, a plan twice, the last day before the first,
  // a number of uses that is not 1 to 1,000,000
  'plan_coupon_percent',
  'plan_coupon_amount',
  'plan_coupon_months',
  'plan_coupon_plan_twice',
  'plan_coupon_dates',
  'plan_coupon_max_uses',
  // Another coupon has the code (409); a payment named it, so what it takes off can't change
  // (409); it is archived, or it is not (409); a plan code no release has (422)
  'plan_coupon_code_taken',
  'plan_coupon_locked',
  'plan_coupon_archived',
  'plan_coupon_not_archived',
  'plan_coupon_plan_unknown',
  // A form body on a route that takes JSON, or the other way round (415, http.ts bodyType)
  'unsupported_media_type',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

// An error code as a field of a response (a payment's receiptError, a shipment's error). One
// schema with a named type, never z.enum(ERROR_CODES) again at each field: the .d.ts of a route
// that holds an inline enum writes every code out, once per field, and with ~650 codes the routes
// of storefront-orders.ts passed what TypeScript will write (TS7056). With the name, the .d.ts
// says `ErrorCodeEnum` instead.
export type ErrorCodeEnum = { readonly [K in ErrorCode]: K };
export const errorCodeSchema: z.ZodEnum<ErrorCodeEnum> = z.enum(ERROR_CODES);

export function isErrorCode(value: unknown): value is ErrorCode {
  return ERROR_CODES.some((code) => code === value);
}

// schema-র ভেতরে মেসেজের জায়গায় code: .min(3, errorCode('slug_too_short'))।
// সাধারণ string লিখলে বানান ভুল ধরা পড়ত না — এই ফাংশন শুধু ErrorCode নেয়
export function errorCode(code: ErrorCode): ErrorCode {
  return code;
}

// schema যেখানে নিজে code দেয়নি (যেমন .max(120)), সেখানে Zod-এর issue দেখে সাধারণ code।
// Zod-এর ক্রম: schema-র নিজের মেসেজ > parse-এর সময় দেওয়া এই map > Zod-এর ইংরেজি মেসেজ
export const contractErrorMap: z.core.$ZodErrorMap = (issue) => {
  switch (issue.code) {
    case 'invalid_type':
      return issue.input === undefined ? 'required' : 'invalid_value';
    case 'too_small':
      return issue.origin === 'string' || issue.origin === 'array' ? 'too_short' : 'too_small';
    case 'too_big':
      return issue.origin === 'string' || issue.origin === 'array' ? 'too_long' : 'too_large';
    case 'invalid_format':
      return 'invalid_format';
    default:
      return 'invalid_value';
  }
};

// RFC 9457 "Problem Details" — HTTP API-র error-এর প্রচলিত আকার (Content-Type:
// application/problem+json)। title/status/detail RFC-র নিজের ফিল্ড; code, params, fieldErrors,
// requestId আমাদের extension। type নেই = RFC অনুযায়ী "about:blank" (title = HTTP status-এর নাম)
export const problemSchema = z.object({
  title: z.string(),
  status: z.number().int(),
  // ইংরেজি, ডেভেলপার আর লগের জন্য — UI এটা দেখায় না, code অনুবাদ করে দেখায়
  detail: z.string(),
  // z.string(), enum না: নতুন সার্ভার নতুন code পাঠালে পুরনো ক্লায়েন্ট (অফলাইন PWA-র ক্যাশ)
  // parse-এ ভেঙে পড়বে না; isErrorCode() দিয়ে চেনা code-এ নামানো হয়
  code: z.string(),
  params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
  // ফিল্ডের পাথ (react-hook-form-এর মতো: "items.0.qty") → সেই ফিল্ডের error code
  fieldErrors: z.record(z.string(), z.array(z.string())).optional(),
  requestId: z.string().optional(),
});

export type Problem = z.infer<typeof problemSchema>;
