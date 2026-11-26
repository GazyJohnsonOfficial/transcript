import { Router, type IRouter } from "express";
import healthRouter from "./health";
import storageRouter from "./storage";
import transcriptRequestsRouter from "./transcriptRequests";
import paymentsRouter from "./payments";
import { apiErrorHandler } from "../lib/routeHelpers";
import { rateLimit } from "../lib/rateLimit";

const router: IRouter = Router();

router.use(healthRouter);
router.use(rateLimit({ windowMs: 60_000, max: 600 }));
router.use(paymentsRouter);
router.use(transcriptRequestsRouter);
router.use(storageRouter);
router.use(apiErrorHandler);

export default router;
