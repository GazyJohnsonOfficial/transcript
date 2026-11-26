import app from "./app";
import { logger } from "./lib/logger";
import { cleanupOrphanedUploads } from "./routes/storage";

const rawPort = process.env.API_PORT ?? process.env.PORT ?? "5000";
const port = Number(rawPort);

if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  throw new Error(`Invalid API_PORT value: "${rawPort}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});

const runOrphanCleanup = () => {
  cleanupOrphanedUploads()
    .then((removed) => {
      if (removed > 0) {
        logger.info({ removed }, "Removed orphaned uploads");
      }
    })
    .catch((error) => {
      logger.error({ err: error }, "Orphaned upload cleanup failed");
    });
};
runOrphanCleanup();
setInterval(runOrphanCleanup, 6 * 60 * 60 * 1000).unref();
