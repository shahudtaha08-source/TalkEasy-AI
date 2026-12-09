# Find Help — Manual Verification Checklist

_Date prepared: 2026-12-09 (Asia/Kolkata)_
_Status: **not performed.** This checklist prepares the human verification; no one
has called any number or confirmed any provider in Phase 3._

Source of truth for the UI: `client/src/data/findhelp-verification.ts`.
Audit history: `docs/findhelp-provider-audit.md`.
Automated guards: `tests/findhelp-safety.test.ts`, `e2e/findhelp.spec.ts`.

## 1. Rules

1. **Do not edit the data file from memory or a search snippet.** Only record a
   result after a person actually checks the published official source or calls
   the number.
2. Use **two reviewers** for every change to an emergency number or its hours
   (one calls, one independently confirms the official page/number).
3. A failed fetch, IVR loop, or unanswered call is **not** evidence that a
   provider does not exist. Mark it `unverified` and write what happened.
4. Never invent a phone number, address, opening hours, or verification date.
5. Record the **date checked**, **who checked**, **what was dialled/opened**, and
   **what was actually said/shown**. Keep personal data out of the report.
6. If a published number is wrong or disconnected: remove it from the UI and mark
   the provider unverified. Do not guess a replacement.

## 2. Emergency / crisis entries (highest priority)

Check each row against the provider's **own** official page, then call it.

| Entry | Currently shown | What to verify | Official source to use | Pass criteria |
| --- | --- | --- | --- | --- |
| National Emergency | `112` | Number is current and free | Government/emergency services page | Number connects/announces emergency service |
| Tele MANAS | `14416`, alternate `1800-89-14416`, “24/7” | Both numbers exist; hours; language coverage | `https://telemanas.mohfw.gov.in/` (was unreachable in the audit) | Official MoHFW/DGHS page reachable and lists both numbers + hours; at least one call answered |
| Kiran Helpline | `1800-599-0019`, “24/7, toll-free” | Number still active; hours | PIB release `https://www.pib.gov.in/pressreleaseshare.aspx?prid=1652240` and/or official page | Number connects; hours match |
| Vandrevala Foundation | `+91 9999 666 555` | Number current; operating hours (currently “not confirmed”) | `https://www.vandrevalafoundation.com/paid-counseling/contact-us` | Official page still lists the number; call answered or documented hours |
| iCall (TISS) | `9152987821`, Mon–Sat 8:00am–9:00pm IST | Number; exact hours; timezone | `https://icallhelpline.org/` | Official page and call/IVR agree on hours |

### 2.1 Call log template (one row per attempt)

| Field | Value |
| --- | --- |
| Entry | e.g. Tele MANAS `14416` |
| Date/time (IST) | |
| Dialled from (network/region only — no personal number) | |
| Who checked | |
| Result | answered / IVR / busy / disconnected / wrong number / no answer |
| Spoken hours / language / IVR menu | |
| Second independent check (name/date/source) | |
| Decision | keep / correct / remove / mark unverified |

## 3. Provider directory

The audit could not verify these providers. A directory card is only
`website-verified` when the official site answered; it does **not** mean the
clinic, phone, price, or current availability was confirmed.

| Provider | Current status | What to check | Pass criteria |
| --- | --- | --- | --- |
| Amaha (InnerHour) | `unverified` (fetch failed) | Official site reachable; India service scope | Site loads and states India service |
| IHBAS Delhi | `unverified` (fetch failed) | Official Delhi-government page; address/phone | Official page reachable with current contact |
| Therapize India | `unverified` (both hostnames failed) | Official site/contact | Site loads with current contact |
| Fortis Mental Health | `unverified` (HTTP 403 bot protection) | Official page via a normal browser | Page loads; mental-health service + contact confirmed |
| NIMHANS Outreach (Mumbai/Delhi/Hyderabad/Kolkata/Kerala) | `unverified` — no source/address/phone | Whether these outreach centres still exist and where | Official NIMHANS page lists each centre |
| Symbiosis University Counselling | `unverified` — no source | Official university counselling page | Official page reachable |
| Vidyasagar Hospital | `unverified` — no source | Official hospital page | Official page reachable |
| AMRI Mental Health | `unverified` — no source | Official hospital page | Official page reachable |
| SMS Medical College Psychiatry | `unverified` — no source | Official college/hospital page | Official page reachable |
| KGMU Psychiatry Dept | `unverified` — no source | Official university page | Official page reachable |
| Institute of Mental Health (Thiruvananthapuram) | `unverified` — no source | Official Kerala health page | Official page reachable |
| Vandrevala Foundation (provider card) | `website-verified` | Website + phone on emergency card | Consistent with emergency entry |
| Talkspace / BetterHelp | `website-verified` but US-oriented | Whether to keep in an India-only directory | Product decision recorded |

## 4. Acceptance criteria

A helpline/provider may be promoted from `unverified`/`secondary` only when:

- [ ] The official source page was opened by a reviewer and its URL recorded.
- [ ] The number/hours on the page match the UI text.
- [ ] A call attempt was made for every emergency number (result recorded).
- [ ] A second reviewer independently confirmed number and hours.
- [ ] `lastVerifiedAt` is the actual check date (not the audit date).
- [ ] A short `verificationNote` states what was confirmed and what was not.
- [ ] `tests/findhelp-safety.test.ts` and `e2e/findhelp.spec.ts` still pass.

## 5. How to apply the results

1. Edit `client/src/data/findhelp-verification.ts` only.
2. Update `FINDHELP_VERIFIED_AT` only if **all** entries were re-checked on that
   date; otherwise use per-entry `lastVerifiedAt`.
3. If a number changed, remove the old string from both the data file and any
   tests that assert its absence (the guard test intentionally fails if the
   withdrawn number reappears).
4. Run:

```sh
npm.cmd test
npm.cmd run test:e2e
```

5. Attach the call log and screenshots to the release record. Do not paste phone
   numbers of individual callers, recordings, or personal data into the repo.

## 6. Sign-off

| Role | Name | Date | Signature/approval ref |
| --- | --- | --- | --- |
| Caller 1 | | | |
| Independent reviewer | | | |
| Product/safety owner | | | |

**Not verified by this Phase 3 run.** Until this table is completed, the release
must describe Find Help as “verify by phone before relying on it”.
