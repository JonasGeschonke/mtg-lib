# The app runs on the local network by default

This is a private household tool, not a public service, so the app is served LAN-only under a stable hostname from router or local DNS with a DHCP reservation, rather than a router-assigned IP, with the base URL stored in instance settings. The default deployment has no cloud dependency, though the data layer may alternatively be Supabase Cloud (ADR 0013). Consequences: **QR Labels** resolve only while on the LAN, changing the hostname forces reprinting, and public hosting through a reverse proxy or remote access is future work.
