import { clerkClient, getAuth } from "@clerk/express";
import type { Request, Response } from "express";
import { eq, sql } from "drizzle-orm";
import { db, usingSqlite, userRolesTable } from "@workspace/db";
import {
  getVerifiedPrimaryEmail,
  matchesVerifiedAdminEmail,
} from "./authPolicy";

export type AccountRole = "applicant" | "admin";

export interface Principal {
  userId: string;
  role: AccountRole;
}

export function sendApiError(res: Response, status: number, message: string) {
  return res.status(status).json({ error: message });
}

type ClerkUser = Awaited<ReturnType<typeof clerkClient.users.getUser>>;
const CLERK_USER_CACHE_TTL_MS = 60_000;
const CLERK_USER_CACHE_MAX = 500;
const clerkUserCache = new Map<
  string,
  { user: ClerkUser; expiresAt: number }
>();

async function getClerkUser(userId: string): Promise<ClerkUser> {
  const now = Date.now();
  const cached = clerkUserCache.get(userId);
  if (cached && cached.expiresAt > now) return cached.user;
  const user = await clerkClient.users.getUser(userId);
  if (clerkUserCache.size >= CLERK_USER_CACHE_MAX) clerkUserCache.clear();
  clerkUserCache.set(userId, {
    user,
    expiresAt: now + CLERK_USER_CACHE_TTL_MS,
  });
  return user;
}

async function resolveRole(userId: string): Promise<AccountRole> {
  const [existing] = await db
    .select({ role: userRolesTable.role })
    .from(userRolesTable)
    .where(eq(userRolesTable.clerkUserId, userId))
    .limit(1);

  const legacyHost = existing?.role === "host";
  if (legacyHost) {
    await db
      .update(userRolesTable)
      .set({ role: "applicant", updatedAt: new Date() })
      .where(eq(userRolesTable.clerkUserId, userId));
  }
  let existingRole: AccountRole | undefined = existing
    ? existing.role === "admin"
      ? "admin"
      : "applicant"
    : undefined;

  const adminEmail = process.env.TTU_ADMIN_EMAIL?.trim().toLowerCase();
  if (existing) {
    if (existingRole === "admin") {
      const clerkUser = await getClerkUser(userId);
      const verifiedPrimaryEmail = getVerifiedPrimaryEmail(clerkUser);
      if (!verifiedPrimaryEmail) {
        await db.transaction(async (tx) => {
          if (!usingSqlite) {
            await tx.execute(sql`select pg_advisory_xact_lock(126903047, 1)`);
          }
          await tx
            .update(userRolesTable)
            .set({ role: "applicant", updatedAt: new Date() })
            .where(eq(userRolesTable.clerkUserId, userId));
        });
        return "applicant";
      }
      await db
        .update(userRolesTable)
        .set({ email: verifiedPrimaryEmail })
        .where(eq(userRolesTable.clerkUserId, userId));
    }
    if (adminEmail && existingRole !== "admin") {
      const clerkUser = await getClerkUser(userId);
      const primaryEmail = getVerifiedPrimaryEmail(clerkUser);
      if (matchesVerifiedAdminEmail(clerkUser, adminEmail) && primaryEmail) {
        await db.transaction(async (tx) => {
          if (!usingSqlite) {
            await tx.execute(sql`select pg_advisory_xact_lock(126903047, 1)`);
          }
          await tx
            .update(userRolesTable)
            .set({ role: "applicant", updatedAt: new Date() })
            .where(eq(userRolesTable.role, "admin"));
          await tx
            .update(userRolesTable)
            .set({ email: primaryEmail, role: "admin", updatedAt: new Date() })
            .where(eq(userRolesTable.clerkUserId, userId));
        });
        return "admin";
      }
    }
    return existingRole ?? "applicant";
  }

  let role: AccountRole = "applicant";
  let email: string | null = null;
  if (adminEmail) {
    const clerkUser = await getClerkUser(userId);
    email = getVerifiedPrimaryEmail(clerkUser);
    if (matchesVerifiedAdminEmail(clerkUser, adminEmail)) role = "admin";
  }

  if (role === "admin") {
    await db.transaction(async (tx) => {
      if (!usingSqlite) {
        await tx.execute(sql`select pg_advisory_xact_lock(126903047, 1)`);
      }
      await tx
        .update(userRolesTable)
        .set({ role: "applicant", updatedAt: new Date() })
        .where(eq(userRolesTable.role, "admin"));
      await tx
        .insert(userRolesTable)
        .values({ clerkUserId: userId, email, role })
        .onConflictDoNothing();
    });
  } else {
    await db
      .insert(userRolesTable)
      .values({ clerkUserId: userId, email, role })
      .onConflictDoNothing();
  }

  const [created] = await db
    .select({ role: userRolesTable.role })
    .from(userRolesTable)
    .where(eq(userRolesTable.clerkUserId, userId))
    .limit(1);

  return created?.role === "admin" ? "admin" : "applicant";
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
    sendApiError(
      res,
      403,
      "You do not have permission to access this resource.",
    );
    return null;
  }

  return { userId, role };
}

export async function findClerkUserByEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  const users = await clerkClient.users.getUserList({
    emailAddress: [normalized],
    limit: 10,
  });
  return users.data.find((user) =>
    user.emailAddresses.some(
      (address) =>
        address.id === user.primaryEmailAddressId &&
        address.emailAddress.toLowerCase() === normalized,
    ),
  );
}

export async function getVerifiedClerkPrimaryEmail(userId: string) {
  const user = await getClerkUser(userId);
  return getVerifiedPrimaryEmail(user);
}
