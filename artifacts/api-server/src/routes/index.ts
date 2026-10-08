import { Router, type IRouter } from "express";
import healthRouter from "./health";
import storageRouter from "./storage";
import transcriptRequestsRouter from "./transcriptRequests";
import { apiErrorHandler } from "../lib/routeHelpers";

const router: IRouter = Router();

router.use(healthRouter);
router.use(transcriptRequestsRouter);
router.use(storageRouter);
router.use(apiErrorHandler);

export default router;
