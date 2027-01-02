# Creative Guild Full-Lifecycle Outlet Companion v2.0 (Chrome MV3)

Open-source, zero-trust Chrome extension that assists makers across all **5 full-lifecycle stages × 41 verified outlets** — PCB fabrication (JLC / JLCPCB / PCBWay / Seeed Fusion / OSH Park / NextPCB / AISLER / Elecrow), 3D printing (Bambu MakerWorld CN & Global / JLC3DP / WeNext / Craftcloud / PCBWay 3D / Printables), CNC & OEM manufacturing (Xometry / MFG.com / Thomasnet / JLCCNC / 1688), crowdfunding (Kickstarter / Indiegogo / Crowd Supply / BackerKit / Modian / Xiaomi Youpin / Makuake), and retail/digital channels (Taobao / JD / Pinduoduo / Xiaohongshu / Douyin Shop / Amazon / Walmart / Etsy / Shopify / Tindie / Lectronz / Cults3D / Creem) — using your own browser sessions.

## Zero-Trust Guarantees

- **Minimal Permissions**: Only `storage` + explicit domain allowlist in `manifest.json` (never `<all_urls>`).
- **No Credential Handling**: Never reads, stores, or transmits passwords, OAuth tokens, or cookies.
- **No CAPTCHA Bypass**: Never touches reCAPTCHA, DataDome, or platform anti-bot checks; users complete verification manually.
- **Human-in-the-Loop**: Never auto-clicks Checkout, Place Order, Submit RFQ, or Publish buttons.

## Installation (Unpacked)

1. Download and unzip `creative-guild-order-companion-mv3.zip` from `https://guild.vcorp.ai/api/companion/extension.zip`.
2. Open `chrome://extensions` in Chrome and toggle **Developer mode** ON.
3. Click **Load unpacked** and select the extracted `creative-guild-order-companion` folder.
