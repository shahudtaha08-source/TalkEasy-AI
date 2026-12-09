/**
 * Find Help provider and helpline provenance.
 *
 * This module is deliberately dependency-free so the verification data can be
 * unit-tested without rendering React. Every entry records what was actually
 * checked, when, and what could not be checked. It must never be used to claim
 * complete coverage: `unverified` means "no reliable primary source was
 * available", not "the provider does not exist".
 */

export const FINDHELP_VERIFIED_AT = "2026-12-08";

export type EmergencyVerification = "verified" | "secondary" | "standard" | "unverified";

export interface EmergencyResource {
  title: string;
  number: string;
  alternateNumber?: string;
  desc: string;
  /** Geographic availability and operating window, as far as this audit could confirm. */
  availability: string;
  sourceUrl: string | null;
  sourceLabel: string;
  lastVerifiedAt: string | null;
  verification: EmergencyVerification;
  verificationNote?: string;
}

export const EMERGENCY_RESOURCES: EmergencyResource[] = [
  {
    title: "National Emergency",
    number: "112",
    desc: "Police, Fire, Ambulance - 24/7",
    availability: "India, 24/7",
    sourceUrl: null,
    sourceLabel: "National emergency number (not re-fetched in this audit)",
    lastVerifiedAt: null,
    verification: "standard",
  },
  {
    title: "Tele MANAS",
    number: "14416",
    alternateNumber: "1800-89-14416",
    desc: "National Mental Health Helpline - 24/7",
    availability: "India, 24/7 (per secondary sources)",
    sourceUrl: "https://telemanas.mohfw.gov.in/",
    sourceLabel: "MoHFW Tele MANAS (primary source unreachable)",
    lastVerifiedAt: null,
    verification: "secondary",
    verificationNote:
      "The official Tele MANAS site could not be reached from this environment. The number is corroborated by secondary government/college pages; confirm before relying on it.",
  },
  {
    title: "Kiran Helpline",
    number: "1800-599-0019",
    desc: "Mental health rehabilitation - 24/7, toll-free",
    availability: "India, 24/7, toll-free",
    sourceUrl: "https://www.pib.gov.in/pressreleaseshare.aspx?prid=1652240",
    sourceLabel: "PIB press release (Government of India)",
    lastVerifiedAt: FINDHELP_VERIFIED_AT,
    verification: "verified",
  },
  {
    title: "Vandrevala Foundation",
    number: "+91 9999 666 555",
    desc: "Crisis support & suicide prevention",
    availability: "India (operating hours not confirmed in this audit)",
    sourceUrl: "https://www.vandrevalafoundation.com/paid-counseling/contact-us",
    sourceLabel: "Vandrevala Foundation contact page",
    lastVerifiedAt: FINDHELP_VERIFIED_AT,
    verification: "verified",
    verificationNote:
      "Official contact page lists the current number. The previously displayed number was not found on the pages checked and has been removed.",
  },
  {
    title: "iCall (TISS)",
    number: "9152987821",
    desc: "Psychosocial helpline - Mon-Sat 8:00am-9:00pm IST",
    availability: "India (Mon-Sat 8:00am-9:00pm IST)",
    sourceUrl: "https://icallhelpline.org/",
    sourceLabel: "iCall official site",
    lastVerifiedAt: FINDHELP_VERIFIED_AT,
    verification: "verified",
    verificationNote:
      "Official site states Monday to Saturday 8:00am-9:00pm. The previous 8am-10pm hours were incorrect.",
  },
];

export type ProviderVerification = "website-verified" | "unverified";

export interface ProviderProvenance {
  status: ProviderVerification;
  lastVerifiedAt: string | null;
  hours?: string;
  availability: string;
  note?: string;
}

/**
 * Per-provider provenance, keyed by the exact name used in FindHelp.tsx.
 *
 * `website-verified` only means the provider's official website answered during
 * the audit. It does NOT mean the specific clinic, phone number, price, or
 * current availability was confirmed.
 */
export const PROVIDER_PROVENANCE: Record<string, ProviderProvenance> = {
  "NIMHANS": {
    status: "website-verified",
    lastVerifiedAt: FINDHELP_VERIFIED_AT,
    availability: "Bengaluru, Karnataka (in person)",
  },
  "Mpower Minds": {
    status: "website-verified",
    lastVerifiedAt: FINDHELP_VERIFIED_AT,
    availability: "Mumbai, Maharashtra (in person / online)",
  },
  "iCall TISS": {
    status: "website-verified",
    lastVerifiedAt: FINDHELP_VERIFIED_AT,
    hours: "Mon-Sat 8:00am-9:00pm IST",
    availability: "India (phone/email, online)",
  },
  "Talkspace (Online)": {
    status: "website-verified",
    lastVerifiedAt: FINDHELP_VERIFIED_AT,
    availability: "International (online)",
    note: "US-oriented service; confirm India availability and pricing before referral.",
  },
  "Talkspace": {
    status: "website-verified",
    lastVerifiedAt: FINDHELP_VERIFIED_AT,
    availability: "International (online)",
    note: "US-oriented service; confirm India availability and pricing before referral.",
  },
  "Amaha (InnerHour)": {
    status: "unverified",
    lastVerifiedAt: null,
    availability: "India (online)",
    note: "Official site could not be reached from this environment.",
  },
  "YourDOST": {
    status: "website-verified",
    lastVerifiedAt: FINDHELP_VERIFIED_AT,
    availability: "India (online)",
  },
  "NIMHANS Outreach Mumbai": {
    status: "unverified",
    lastVerifiedAt: null,
    availability: "Mumbai, Maharashtra (in person)",
    note: "No source URL, address or phone is stored in the app.",
  },
  "NIMHANS Outreach": {
    status: "unverified",
    lastVerifiedAt: null,
    availability: "Delhi (in person)",
    note: "No source URL, address or phone is stored in the app.",
  },
  "NIMHANS Outreach Hyderabad": {
    status: "unverified",
    lastVerifiedAt: null,
    availability: "Hyderabad, Telangana (in person)",
    note: "No source URL, address or phone is stored in the app.",
  },
  "NIMHANS Outreach Kolkata": {
    status: "unverified",
    lastVerifiedAt: null,
    availability: "Kolkata, West Bengal (in person)",
    note: "No source URL, address or phone is stored in the app.",
  },
  "NIMHANS Outreach Kerala": {
    status: "unverified",
    lastVerifiedAt: null,
    availability: "Kochi, Kerala (in person)",
    note: "No source URL, address or phone is stored in the app.",
  },
  "Symbiosis University Counselling": {
    status: "unverified",
    lastVerifiedAt: null,
    availability: "Pune, Maharashtra (in person)",
    note: "No source URL, address or phone is stored in the app.",
  },
  "Vandrevala Foundation": {
    status: "website-verified",
    lastVerifiedAt: FINDHELP_VERIFIED_AT,
    availability: "India (phone/online)",
    note: "See the emergency helpline card for the verified number.",
  },
  "IHBAS Delhi": {
    status: "unverified",
    lastVerifiedAt: null,
    availability: "New Delhi (in person)",
    note: "Official site could not be reached from this environment.",
  },
  "Fortis Mental Health": {
    status: "unverified",
    lastVerifiedAt: null,
    availability: "New Delhi (in person)",
    note: "Official site blocked automated checks.",
  },
  "Therapize India": {
    status: "unverified",
    lastVerifiedAt: null,
    availability: "India (online)",
    note: "Official site could not be reached from this environment.",
  },
  "Banyan": {
    status: "website-verified",
    lastVerifiedAt: FINDHELP_VERIFIED_AT,
    availability: "Chennai, Tamil Nadu (in person)",
  },
  "Vidyasagar Hospital": {
    status: "unverified",
    lastVerifiedAt: null,
    availability: "Chennai, Tamil Nadu (in person)",
    note: "No source URL, address or phone is stored in the app.",
  },
  "AMRI Mental Health": {
    status: "unverified",
    lastVerifiedAt: null,
    availability: "Ahmedabad, Gujarat (in person)",
    note: "No source URL, address or phone is stored in the app.",
  },
  "SMS Medical College Psychiatry": {
    status: "unverified",
    lastVerifiedAt: null,
    availability: "Jaipur, Rajasthan (in person)",
    note: "No source URL, address or phone is stored in the app.",
  },
  "KGMU Psychiatry Dept": {
    status: "unverified",
    lastVerifiedAt: null,
    availability: "Lucknow, Uttar Pradesh (in person)",
    note: "No source URL, address or phone is stored in the app.",
  },
  "Institute of Mental Health": {
    status: "unverified",
    lastVerifiedAt: null,
    availability: "Thiruvananthapuram, Kerala (in person)",
    note: "No source URL, address or phone is stored in the app.",
  },
  "BetterHelp": {
    status: "website-verified",
    lastVerifiedAt: FINDHELP_VERIFIED_AT,
    availability: "International (online)",
    note: "US-oriented service; confirm India availability and pricing before referral.",
  },
};

export function emergencyVerificationLabel(resource: EmergencyResource): string {
  switch (resource.verification) {
    case "verified":
      return `Verified${resource.lastVerifiedAt ? ` ${resource.lastVerifiedAt}` : ""}`;
    case "secondary":
      return "Secondary evidence only - primary source unreachable";
    case "standard":
      return "Standard public number - not re-verified in this audit";
    default:
      return "Unverified";
  }
}

export function providerProvenance(name: string): ProviderProvenance {
  return (
    PROVIDER_PROVENANCE[name] ?? {
      status: "unverified",
      lastVerifiedAt: null,
      availability: "Not confirmed",
      note: "No provenance record for this listing.",
    }
  );
}
