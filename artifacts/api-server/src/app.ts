import express, { type Express, type Request } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import router from "./routes";
import { logger } from "./lib/logger";
import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
  getClerkProxyHost,
} from "./middlewares/clerkProxyMiddleware";

const app: Express = express();
app.set("trust proxy", 1);

function allowedOrigins(): Set<string> {
  const origins = new Set<string>();
  for (const value of [
    process.env.FRONTEND_URL,
    process.env.LOCAL_APP_ORIGIN,
    ...(process.env.CORS_ALLOWED_ORIGINS?.split(",") ?? []),
  ]) {
    const origin = value?.trim();
    if (origin) origins.add(origin.replace(/\/$/, ""));
  }
  return origins;
}

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  const normalized = origin.replace(/\/$/, "");
  if (allowedOrigins().has(normalized)) return true;
  if (process.env.NODE_ENV !== "production") {
    try {
      const { hostname } = new URL(normalized);
      return ["localhost", "127.0.0.1", "::1"].includes(hostname);
    } catch {
      return false;
    }
  }
  return false;
}

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
app.use(
  cors({
    credentials: true,
    origin: (origin, callback) =>
      callback(null, isAllowedOrigin(origin) ? origin : false),
  }),
);
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (process.env.NODE_ENV === "production") {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=15552000; includeSubDomains",
    );
  }
  next();
});
app.use(
  "/api/payments/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
);
app.use(express.json({ limit: "256kb" }));
app.use(express.urlencoded({ extended: true, limit: "100kb" }));
const clerkConfig =
  process.env.NODE_ENV === "production"
    ? (req: Request) => ({
        publishableKey: publishableKeyFromHost(
          getClerkProxyHost(req) ?? "",
          process.env.CLERK_PUBLISHABLE_KEY ?? "",
        ),
      })
    : { publishableKey: process.env.CLERK_PUBLISHABLE_KEY ?? "" };

app.use(clerkMiddleware(clerkConfig));

app.use("/api", router);

export default app;
