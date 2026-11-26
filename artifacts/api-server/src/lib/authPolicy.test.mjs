import assert from "node:assert/strict";
import test from "node:test";
import {
  getVerifiedPrimaryEmail,
  matchesVerifiedAdminEmail,
} from "./authPolicy.ts";

const user = (emailAddress, status = "verified") => ({
  primaryEmailAddressId: "primary",
  emailAddresses: [
    {
      id: "primary",
      emailAddress,
      verification: { status },
    },
  ],
});

test("returns the normalized address only when the primary email is verified", () => {
  assert.equal(getVerifiedPrimaryEmail(user(" Admin@Example.com ")), "admin@example.com");
  assert.equal(getVerifiedPrimaryEmail(user("admin@example.com", "unverified")), null);
});

test("does not treat a verified secondary address as the primary email", () => {
  const identity = {
    primaryEmailAddressId: "primary",
    emailAddresses: [
      { id: "primary", emailAddress: "admin@example.com", verification: { status: "unverified" } },
      { id: "secondary", emailAddress: "admin@example.com", verification: { status: "verified" } },
    ],
  };
  assert.equal(getVerifiedPrimaryEmail(identity), null);
});

test("bootstraps admin only for an exact configured verified primary email", () => {
  assert.equal(matchesVerifiedAdminEmail(user("Admin@Example.com"), " admin@example.com "), true);
  assert.equal(matchesVerifiedAdminEmail(user("admin@example.com", "unverified"), "admin@example.com"), false);
  assert.equal(matchesVerifiedAdminEmail(user("other@example.com"), "admin@example.com"), false);
  assert.equal(matchesVerifiedAdminEmail(user("admin@example.com"), undefined), false);
});
