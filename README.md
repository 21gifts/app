# 21.gifts — app

Web frontend for [21.gifts](https://21.gifts) — marketing landing, about page,
legal page, handbook at `/handbook`, and the Bitcoin gift app on the public apex.

> **Hard rule: every event reaches the user in under one second, event-based.**
> A payment, a new status, a balance, a message or an approval must arrive as an event over an open connection, never
> through a cron job, a timer or a polling loop. The app does not meet this everywhere yet; each such place is a defect.
> The full rule is binding for every change:
> [CONTRIBUTING.md](CONTRIBUTING.md#hard-rule-every-event-reaches-the-user-in-under-one-second-event-based).

This repository carries only frontend-specific code and docs. The canonical
project documentation (concept, protocol, decisions) lives in
[`21gifts/api`](https://github.com/21gifts/api) —
[`CONCEPT.md`](https://github.com/21gifts/api/blob/develop/CONCEPT.md).
