# Creative Guild Order Companion (Chrome MV3)

Open-source, zero-trust Chrome extension that assists makers when ordering open-source hardware parts on **Xometry.com**, **MFG.com**, and **Thomasnet.com** using their own browser accounts.

## Zero-Trust Guarantees

- **Minimal Permissions**: Only `storage` + explicit host permissions for `https://guild.vcorp.ai/*`, `https://*.xometry.com/*`, `https://*.mfg.com/*`, and `https://*.thomasnet.com/*`.
- **No Credential Handling**: Never reads, stores, or transmits passwords, Auth0 tokens, or cookies.
- **No CAPTCHA Bypass**: Never touches Google reCAPTCHA or DataDome challenges; users complete any verification manually.
- **Human-in-the-Loop**: Never auto-clicks Checkout, Place Order, Payment, or Submit RFQ buttons.

## Installation (Unpacked)

1. Download and unzip `creative-guild-order-companion-mv3.zip` from `https://guild.vcorp.ai/api/companion/extension.zip`.
2. Open `chrome://extensions` in Chrome and toggle **Developer mode** ON.
3. Click **Load unpacked** and select the extracted `creative-guild-order-companion` folder.
