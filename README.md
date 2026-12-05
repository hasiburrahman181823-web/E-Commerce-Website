# WearTime

WearTime is a winter-first fashion storefront with separate customer and administrator accounts. The demo inventory contains 36 distinct product styles and 576 department and color SKUs. Each shopper-facing card groups the available departments and colors. The admin catalog retains individual SKUs for stock and price management.

## Run locally

Requires Node.js 22.13 or newer. No dependency installation is needed.

```powershell
npm.cmd start
```

- Storefront [127.0.0.1:8787](http://127.0.0.1:8787/)
- Admin sign-in [127.0.0.1:8787/admin](http://127.0.0.1:8787/admin)
- First-admin setup [127.0.0.1:8787/admin/setup](http://127.0.0.1:8787/admin/setup)

Open `.data/setup-code` to retrieve the automatically generated first-admin setup code. The form closes after the first administrator is created. Use a different email and phone for a separate customer account. The local database and generated password pepper are inside `.data`. Preserve them together when backing up the store.

## Build and verification

```powershell
npm.cmd test
npm.cmd run build
```

The frontend, API and routing ship as a Worker entry point at `dist/server/index.js`. The hosted environment uses the `DB` D1 binding and the migrations in `drizzle`. Provision `WEARTIME_PASSWORD_PEPPER` as a long random secret and `WEARTIME_SETUP_CODE` as an independent one-time setup secret before deploying. The password pepper must stay consistent across deployments for existing credentials to work.

The hosted app also requires the `MEDIA` R2 binding for staff product photo uploads and a stable 32-byte hexadecimal `WEARTIME_SETTINGS_KEY` secret for merchant credentials encrypted in D1. Retain that key across deployments.

## Checkout

Cash on delivery is available for Bangladesh addresses. Delivery costs BDT 150 and is free from BDT 6,000. Order history stores the fulfillment and payment states. Admin staff handle fulfillment directly in the order panel.

On the public HTTPS storefront, open `/admin#payments` and enter the Store ID and Store Password from the SSLCOMMERZ merchant dashboard in **Live** mode. The connection check queries a transaction reference and does not initiate a payment. The Store ID must have bKash, Nagad and the supported cards enabled. Set the IPN address shown on the admin page in SSLCOMMERZ. A separate Sandbox mode records test orders. Configure production payment credentials from the intended storefront origin.

Online checkout uses the SSLCOMMERZ hosted payment page. WearTime reconciles payments by checking the provider's result, order ID, amount, currency, payment channel and risk status. Admin staff can recheck a pending payment from Orders. Paid cancellations require handling through the merchant dashboard.

## Editorial photography

- Hero photograph by [Lizzie Burton](https://www.pexels.com/photo/a-couple-walking-while-holding-hands-during-winter-14601822/), Pexels.
- Menswear photograph by [Iqbal farooz](https://www.pexels.com/photo/portrait-of-brunette-man-in-mountains-in-winter-16561603/), Pexels.
- Womenswear photograph from [Pexels](https://www.pexels.com/photo/stylish-woman-in-winter-fashion-outdoors-37405289/).
