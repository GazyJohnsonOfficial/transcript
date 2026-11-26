import type { ErrorRequestHandler, NextFunction, Request, Response } from "express";

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function ghsToPesewas(amount: number): number {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new ApiError(
      400,
      "Prices must be a valid non-negative amount with no more than two decimal places.",
    );
  }
  const pesewas = Math.round(amount * 100);
  if (
    !Number.isSafeInteger(pesewas) ||
    Math.abs(amount * 100 - pesewas) > 1e-6
  ) {
    throw new ApiError(
      400,
      "Prices must be a valid amount with no more than two decimal places.",
    );
  }
  return pesewas;
}

export function asyncRoute(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res, next).catch(next);
  };
}

export const apiErrorHandler: ErrorRequestHandler = (
  error: unknown,
  req,
  res,
  next,
) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const status = error instanceof ApiError ? error.status : 500;
  const message =
    error instanceof ApiError ? error.message : "An unexpected service error occurred.";

  req.log?.error?.({ err: error }, "API request failed");
  res.status(status).json({ error: message });
};
