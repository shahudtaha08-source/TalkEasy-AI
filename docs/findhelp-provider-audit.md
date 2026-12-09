# Find Help Provider Audit

_Audit date: 2026-12-08 (Asia/Kolkata)_
_Source of truth: `client/src/data/findhelp-verification.ts` (helpline + provider provenance) and
`client/src/pages/FindHelp.tsx` (presentation)._
_Network checks were run from the project environment with a plain HTTP client; a failed fetch is
recorded as **unverified**, not as "does not exist". No contact details were invented._

## Implementation status (2026-12-08)

The UI now renders every helpline and provider card from the provenance module. Each emergency card
shows the number, alternate number (if any), description, availability, verification state, source
link, source label and "Last verified" date. Each directory card shows availability, hours (where
known), verification state ("Website verified <date>" vs "Unverified — confirm directly") and a
source link. The old Vandrevala number is gone from the UI and the iCall hours are corrected, both
backed by the providers' own sites. Tele MANAS is explicitly labelled secondary evidence.

Human review of the corrected entries is still required before release; an automated fetch is not a
substitute for a person calling the published number.

## Scope

The Find Help page is deliberately **India-only**. It shows a non-India notice and provider budget
labels (`low` = "Free / Low Cost", `medium`, `high`). The directory stores name, type, mode, budget
band, languages and an optional website. It does **not** store addresses, phone numbers, opening
hours, or per-provider last-verified dates. That is itself an audit finding.

## Emergency resources shown in the UI

| UI label | UI number | UI description | Independent finding (2026-12-08) | Status |
| --- | --- | --- | --- | --- |
| National Emergency | `112` | Police, Fire, Ambulance — 24/7 | Standard India emergency number; not re-fetched in this audit | Not re-verified here |
| Tele MANAS | `14416` | National Mental Health Helpline — 24/7 | `https://telemanas.mohfw.gov.in/` failed to load from this environment. Multiple Government/college pages (e.g. Dr. Y.S. Parmar Govt. PG College, Nahan) list `14416` and `1800-89-14416` as 24×7. | **Secondary evidence only — primary source unreachable** |
| Kiran Helpline | `1800-599-0019` | Mental health rehabilitation — Toll-free | Confirmed by the official PIB release “24x7 Toll-Free Mental Health Rehabilitation Helpline Kiran (1800-599-0019) launched in 13 Languages”: `https://www.pib.gov.in/pressreleaseshare.aspx?prid=1652240` (HTTP 200, number and 24×7 present) | **Verified (PIB)** |
| Vandrevala Foundation | `+91 9999 666 555` | Crisis support & suicide prevention | Official contact page (`https://www.vandrevalafoundation.com/paid-counseling/contact-us`, HTTP 200) lists **`+91 9999 666 555`**. The previously displayed `1860-2662-345` was **not found** on the pages checked and has been removed. | **Corrected — official source** |
| iCall (TISS) | `9152987821` | Psychosocial helpline — Mon–Sat 8:00am–9:00pm IST | Official site (`https://icallhelpline.org/`, HTTP 200) publishes `9152987821` and states **Monday–Saturday 8:00 am–9:00 pm**. | **Corrected — official source** |

### Emergency-resource actions

1. ✅ Vandrevala now shows `+91 9999 666 555` from the official contact page; the old number was
   removed. A human call-back check is still required before release.
2. ✅ iCall hours corrected to **8:00 am–9:00 pm**.
3. ⏳ Tele MANAS remains **secondary evidence only** until the official MoHFW/DGHS page is reachable
   and re-checked by a human.
4. ✅ A visible `Last verified` date, source link, source label and availability are rendered on each
   emergency card. Vandrevala availability explicitly says the operating hours were not confirmed.

### Emergency-resource actions — original audit text (superseded)

1. Replace or additionally list Vandrevala's current public number (`+91 9999 666 555`) only after a
   second human check; keep both numbers if the old line is still operational.
2. Correct iCall hours to **8:00 am–9:00 pm** (or re-check before publishing).
3. Re-check Tele MANAS against the official MoHFW/DGHS page when it is reachable, and keep the
   "secondary evidence" caveat until then.
4. Add a visible `Last verified` date and a `Source` link to each emergency card.

## Provider directory

The directory repeats some providers across cities. Unique providers are audited once below.

| Provider (as shown) | Type | App website | Network result (2026-12-08) | Contact in app | Status |
| --- | --- | --- | --- | --- | --- |
| NIMHANS | Hospital | `https://nimhans.ac.in` | HTTP 200 → `https://www.nimhans.ac.in/`, title “Specialized Patient Care Services \| NIMHANS Bangalore” | None | Website verified; contact not provided |
| Mpower Minds | Private Clinic | `https://mpowerminds.com` | HTTP 200, title “Mpower Provides the Best Psychiatry & Counseling Therapy in India” | None | Website verified; contact not provided |
| iCall TISS | University | `https://icallhelpline.org` | HTTP 200 (see corrected hours above) | None | Website verified; hours corrected |
| Talkspace (Online) | Online | `https://www.talkspace.com` | HTTP 200, title “Talkspace - #1 Rated Online Therapy…” | None | Website verified; **US-oriented service**, not India-specific |
| Amaha (InnerHour) | Online | `https://www.amaha.health` | Fetch failed from this environment | None | **Unverified** |
| YourDOST | Online | `https://yourdost.com` | HTTP 200, title “Online Counselling & Emotional Wellness Coach” (`www.yourdost.com` redirects here) | None | Website verified; contact not provided |
| NIMHANS Outreach (Mumbai / Delhi / Hyderabad / Kolkata / Kerala) | Hospital | `null` | No website in source | None | **Unverified — no source, address or phone** |
| Symbiosis University Counselling | University | `null` | No website in source | None | **Unverified** |
| Vandrevala Foundation | Helpline | `null` | See emergency section — official contact page verified | None (provider card) | Website verified; phone shown on emergency card |
| IHBAS Delhi | Hospital | `https://ihbas.delhigovt.nic.in` | Fetch failed from this environment | None | **Unverified** |
| Fortis Mental Health | Hospital | `https://www.fortishealthcare.com` | HTTP 403 (Cloudflare “Just a moment…”) | None | **Unverified — bot protection** |
| Therapize India | Online | `https://therapize.co.in` | Fetch failed (`https://therapize.co.in` and `https://www.therapize.co.in`) | None | **Unverified** |
| Banyan | NGO | `https://thebanyan.org` | HTTP 200, title “Home - The Banyan” | None | Website verified; contact not provided |
| Vidyasagar Hospital | Hospital | `null` | No website in source | None | **Unverified** |
| AMRI Mental Health | Hospital | `null` | No website in source | None | **Unverified** |
| SMS Medical College Psychiatry | Hospital | `null` | No website in source | None | **Unverified** |
| KGMU Psychiatry Dept | Hospital | `null` | No website in source | None | **Unverified** |
| Institute of Mental Health (Thiruvananthapuram) | Hospital | `null` | No website in source | None | **Unverified** |
| BetterHelp (online platforms list) | Online | `https://www.betterhelp.com` | HTTP 200, title “BetterHelp \| Professional Therapy With A Licensed Therapist” | None | Website verified; **US-oriented service**, not India-specific |

## Findings and limits

- **Do not claim full verification.** Eight unique providers have no URL in the source, and four
  listed URLs failed or were blocked from this environment. Those rows remain unverified and are
  labelled as such in the UI.
- **No contact information is displayed for directory providers.** If the product promise is
  "find help", users cannot call or visit a listed local clinic from the card. Provenance metadata is
  now shown, but address/phone/hours are still absent for most providers; add them from official
  sources before presenting the directory as actionable.
- **The two emergency discrepancies found by the audit are fixed** (Vandrevala number, iCall hours)
  from the providers' own pages; a human call check is still required before release.
- **US-only platforms are mixed into an India-only directory** (Talkspace, BetterHelp). They are
  labelled "International" but still appear in the India default view; decide whether to keep them.
- **Tele MANAS primary source was unreachable**, so its entry is supported only by secondary
  government/college pages and is labelled "secondary evidence".
- No address, phone, opening hours, or verification date was fabricated to fill gaps.

## Recommended data model

Add these fields to each provider and render them:

```ts
{
  name: string;
  type: string;
  mode: "online" | "offline";
  budget: "low" | "medium" | "high";
  languages: string[];
  website: string | null;
  phone: string | null;          // only from an official source
  address: string | null;        // only from an official source
  hours: string | null;          // keep the provider's own wording
  availability: string;          // geographic scope + operating window
  sourceUrl: string | null;
  lastVerifiedAt: string | null; // ISO date, human-reviewed
  verification: "website-verified" | "unverified";
  note?: string;                 // what could not be checked
}
```

The implementation in `client/src/data/findhelp-verification.ts` already carries `availability`,
`sourceUrl`, `lastVerifiedAt`, `verification` and `note`; address/phone remain deliberately absent
until an official source can be recorded.

Until that exists, keep the discrepancies above documented and do not describe the directory as
"verified".
