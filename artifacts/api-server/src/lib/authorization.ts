import { clerkClient, getAuth } from "@clerk/express";
import type { Request, Response } from "express";
import { eq } from "drizzle-orm";
import { db, userRolesTable } from "@workspace/db";

export type AccountRole = "applicant" | "host" | "admin";

export interface Principal {
  userId: string;
  role: AccountRole;
}

export function sendApiError(
  res: Response,
  status: number,
  message: string,
) {
  return res.status(status).json({ error: message });
}

async function resolveRole(userId: string): Promise<AccountRole> {
  const [existing] = await db
    .select({ role: userRolesTable.role })
    .from(userRolesTable)
    .where(eq(userRolesTable.clerkUserId, userId))
    .limit(1);

  const adminEmail = process.env.TTU_ADMIN_EMAIL?.trim().toLowerCase();
  if (existing) {
    if (adminEmail && existing.role !== "admin") {
      const clerkUser = await clerkClient.users.getUser(userId);
      const primaryEmail =
        clerkUser.emailAddresses.find(
          (address) => address.id === clerkUser.primaryEmailAddressId,
        )?.emailAddress ?? null;
      if (primaryEmail?.toLowerCase() === adminEmail) {
        await db
          .update(userRolesTable)
          .set({ email: primaryEmail, role: "admin", updatedAt: new Date() })
          .where(eq(userRolesTable.clerkUserId, userId));
        return "admin";
      }
    }
    return existing.role;
  }

  let role: AccountRole = "applicant";
  let email: string | null = null;
  if (adminEmail) {
    const clerkUser = await clerkClient.users.getUser(userId);
    email =
      clerkUser.emailAddresses.find(
        (address) => address.id === clerkUser.primaryEmailAddressId,
      )?.emailAddress ?? null;
    if (email?.toLowerCase() === adminEmail) role = "admin";
  }

  await db
    .insert(userRolesTable)
    .values({ clerkUserId: userId, email, role })
    .onConflictDoNothing();

  const [created] = await db
    .select({ role: userRolesTable.role })
    .from(userRolesTable)
    .where(eq(userRolesTable.clerkUserId, userId))
    .limit(1);

  return created?.role ?? "applicant";
}

export async function requirePrincipal(
  req: Request,
  res: Response,
  allowedRoles?: readonly AccountRole[],
): Promise<Principal | null> {
  const userId = getAuth(req).userId;

  if (!userId) {
    sendApiError(res, 401, "Sign in to continue.");
    return null;
  }

  const role = await resolveRole(userId);
  if (allowedRoles && !allowedRoles.includes(role)) {
    sendApiError(res, 403, "You do not have permission to access this resource.");
    return null;
  }

  return { userId, role };
}

export async function findClerkUserByEmail(email: string) {
  const users = await clerkClient.users.getUserList({
    emailAddress: [email.trim().toLowerCase()],
    limit: 1,
  });
  return users.data.find((user) =>
    user.emailAddresses.some(
      (address) => address.emailAddress.toLowerCase() === email.trim().toLowerCase(),
    ),
  );
}
