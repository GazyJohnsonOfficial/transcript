export interface ClerkEmailAddress {
  id: string;
  emailAddress: string;
  verification?: {
    status?: string | null;
  } | null;
}

export interface ClerkUserIdentity {
  primaryEmailAddressId: string | null;
  emailAddresses: ClerkEmailAddress[];
}

export function getVerifiedPrimaryEmail(
  user: ClerkUserIdentity,
): string | null {
  const primaryEmail = user.emailAddresses.find(
    (address) => address.id === user.primaryEmailAddressId,
  );
  if (primaryEmail?.verification?.status !== "verified") return null;
  return primaryEmail.emailAddress.trim().toLowerCase();
}

export function matchesVerifiedAdminEmail(
  user: ClerkUserIdentity,
  configuredEmail: string | undefined,
): boolean {
  const expectedEmail = configuredEmail?.trim().toLowerCase();
  return Boolean(
    expectedEmail &&
      getVerifiedPrimaryEmail(user) === expectedEmail,
  );
}
