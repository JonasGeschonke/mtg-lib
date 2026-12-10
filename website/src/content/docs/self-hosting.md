---
title: Deployment overview
description: Ways to run MTG Library on your own network.
---

import { Aside } from '@astrojs/starlight/components';

MTG Library is designed to run on a trusted LAN. Pick the deployment guide that matches your
environment, then keep the stack off the public internet.

## Deployment targets

| Target                         | Guide                                                                                          |
| :----------------------------- | :--------------------------------------------------------------------------------------------- |
| Self-hosted Supabase (default) | [Self-hosted guide](https://github.com/JonasGeschonke/mtg-lib/blob/master/docs/self-hosted.md) |
| Supabase Cloud                 | [Cloud guide](https://github.com/JonasGeschonke/mtg-lib/blob/master/docs/cloud.md)             |
| TrueNAS and home servers       | [TrueNAS guide](https://github.com/JonasGeschonke/mtg-lib/blob/master/docs/truenas.md)         |
| Container image and LAN setup  | [Deployment guide](https://github.com/JonasGeschonke/mtg-lib/blob/master/docs/deployment.md)   |

<Aside type="caution" title="Keep it on the LAN">
Do not expose the stack to the internet without reading the project's
[future work notes](https://github.com/JonasGeschonke/mtg-lib/blob/master/docs/future-work.md)
first.
</Aside>
