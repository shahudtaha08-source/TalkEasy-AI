/**
 * Regression guards for the Find Help safety repair.
 *
 * The directory and helplines are India-specific and the provider entries are
 * illustrative, not a verified live register. These tests ensure the UI says so
 * and that no non-India phone numbers or providers were invented.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  EMERGENCY_RESOURCES,
  PROVIDER_PROVENANCE,
  emergencyVerificationLabel,
} from "../client/src/data/findhelp-verification";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf-8");

test("Find Help states that the helplines are India-specific and gives a safe fallback", () => {
  const findHelp = read("client/src/pages/FindHelp.tsx");

  assert.match(findHelp, /t\("emergencyOutsideIndia"\)/);
  assert.match(findHelp, /t\("indiaLabel"\)/);
  // Emergency data lives in the provenance module so it can be audited.
  assert.match(findHelp, /EMERGENCY_RESOURCES/);
  assert.equal(emergency("National Emergency").number, "112");
  assert.equal(emergency("Tele MANAS").number, "14416");
});

test("Find Help discloses that provider listings are illustrative and must be confirmed", () => {
  const findHelp = read("client/src/pages/FindHelp.tsx");
  assert.match(findHelp, /t\("providerDataNotice"\)/);

  const english = read("client/src/i18n/english.ts");
  assert.match(english, /emergencyOutsideIndia:/);
  assert.match(english, /providerDataNotice:/);

  const types = read("client/src/i18n/types.ts");
  assert.match(types, /emergencyOutsideIndia: string;/);
  assert.match(types, /providerDataNotice: string;/);
});

test("Find Help does not claim to have verified live coverage", () => {
  const findHelp = read("client/src/pages/FindHelp.tsx");
  assert.doesNotMatch(findHelp, /verified provider/i);
  assert.doesNotMatch(findHelp, /all providers/i);
});

function emergency(title: string) {
  const found = EMERGENCY_RESOURCES.find((resource) => resource.title === title);
  assert.ok(found, `expected an emergency resource named ${title}`);
  return found;
}

test("Vandrevala uses the number confirmed on its official contact page", () => {
  const vandrevala = emergency("Vandrevala Foundation");
  assert.equal(vandrevala.number, "+91 9999 666 555");
  assert.equal(vandrevala.verification, "verified");
  assert.equal(vandrevala.lastVerifiedAt, "2026-12-08");
  assert.match(vandrevala.sourceUrl ?? "", /vandrevalafoundation\.com/);

  // The old number must not linger in the UI or the provenance data.
  const findHelp = read("client/src/pages/FindHelp.tsx");
  assert.doesNotMatch(findHelp, /1860-2662-345/);
  assert.doesNotMatch(JSON.stringify(EMERGENCY_RESOURCES), /1860-2662-345/);
});

test("iCall uses the hours confirmed on its official site", () => {
  const icall = emergency("iCall (TISS)");
  assert.equal(icall.number, "9152987821");
  assert.match(icall.desc, /Mon-Sat 8:00am-9:00pm IST/);
  assert.doesNotMatch(icall.desc, /10pm/);
  assert.equal(icall.verification, "verified");
  assert.match(icall.sourceUrl ?? "", /icallhelpline\.org/);
});

test("Kiran is backed by the official PIB release", () => {
  const kiran = emergency("Kiran Helpline");
  assert.equal(kiran.number, "1800-599-0019");
  assert.equal(kiran.verification, "verified");
  assert.match(kiran.sourceUrl ?? "", /pib\.gov\.in/);
});

test("Tele MANAS is not presented as primary-source verified", () => {
  const tele = emergency("Tele MANAS");
  assert.equal(tele.number, "14416");
  assert.equal(tele.alternateNumber, "1800-89-14416");
  assert.equal(tele.verification, "secondary");
  assert.equal(tele.lastVerifiedAt, null);
  assert.match(emergencyVerificationLabel(tele), /secondary/i);
  assert.match(tele.verificationNote ?? "", /could not be reached/i);
});

test("provider provenance separates verified websites from unverified listings", () => {
  assert.ok(Object.keys(PROVIDER_PROVENANCE).length >= 20);
  assert.equal(PROVIDER_PROVENANCE["NIMHANS"].status, "website-verified");
  assert.equal(PROVIDER_PROVENANCE["NIMHANS"].lastVerifiedAt, "2026-12-08");
  assert.equal(PROVIDER_PROVENANCE["IHBAS Delhi"].status, "unverified");
  assert.equal(PROVIDER_PROVENANCE["IHBAS Delhi"].lastVerifiedAt, null);
  assert.match(PROVIDER_PROVENANCE["IHBAS Delhi"].note ?? "", /could not be reached/i);

  // No provider entry may claim a phone number that is not in the emergency list.
  for (const provenance of Object.values(PROVIDER_PROVENANCE)) {
    assert.ok(!("phone" in provenance), "provider provenance must not invent a phone field");
  }
});

test("Find Help renders provenance metadata instead of unlabelled contacts", () => {
  const findHelp = read("client/src/pages/FindHelp.tsx");
  assert.match(findHelp, /providerProvenance/);
  assert.match(findHelp, /Verification legend/);
  assert.match(findHelp, /Unverified/);
  assert.match(findHelp, /emergencyVerificationLabel/);
  assert.match(findHelp, /Source/);
});

test("every provider listing has an explicit provenance record", () => {
  const findHelp = read("client/src/pages/FindHelp.tsx");
  const names = [...findHelp.matchAll(/name:\s*"([^"]+)"/g)].map((match) => match[1]);
  const unique = [...new Set(names)];
  assert.ok(unique.length >= 20, "expected the Find Help directory to still list providers");
  for (const name of unique) {
    assert.ok(
      PROVIDER_PROVENANCE[name],
      `${name} is listed in Find Help but has no provenance record`,
    );
  }
});
