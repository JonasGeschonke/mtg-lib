# Future Work

Ideas captured during design that are deliberately outside v1.

- **Scan-to-move**: select **Card Copies**, scan a **Location**'s QR Label, and confirm "move these here", logged as a **Movement**. v1 only opens the Location page on scan.
- **In-app camera scanning / card recognition**: ManaBox remains the external OCR path in v1.
- **Bracket / Game Changer analysis** for Commander decks.
- **Explicit merge imports**: updating existing **Card Copies** from a corrected file.
- **Public hosting**: documented reverse-proxy/TLS setup and hardening for exposing the app beyond the LAN. v1 is LAN-only and assumes a trusted group.
- **Remote access / VPN** for using the instance away from home.
- **Offline / PWA** support for use at events.
- **Per-card QR Labels**, beyond container labels.
- **Value tracking**: market prices, collection totals, gains/losses. v1 stores raw purchase price only.
- **Public or shared deck links**, wishlist, trade matching, collection statistics, notifications.
- **Non-Commander format rule engines**, plus Companion and sideboard support.
- **Per-user private collections**; v1 is a trusted instance with shared read access.
- **Magic-link / OAuth login and self-service password reset**; v1 has no SMTP dependency.
- **Foreign-language catalog mirroring**; v1 fetches foreign printings on demand.
