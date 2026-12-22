import cors from "cors";
import express from "express";
import { discRouter } from "./routes/disc.js";
import { jobsRouter } from "./routes/jobs.js";
import { metadataRouter } from "./routes/metadata.js";
import { ripRouter } from "./routes/rip.js";
import { reconcileStaleJobs } from "./services/jobRunner.js";
import { seedBuiltinProviders } from "./services/providerSeed.js";

// sizeBytes est un BigInt (fichiers > 2 Go) : JSON.stringify ne sait pas les sérialiser.
(BigInt.prototype as unknown as { toJSON: () => number }).toJSON = function (this: bigint) {
  return Number(this);
};

// Express 4 ne rattrape pas les erreurs des routes async : sans ceci, une seule
// requête en erreur fait planter le processus et tue le rip en cours.
process.on("unhandledRejection", (reason) => {
  console.error("[unhandledRejection]", reason);
});

const app = express();
const port = process.env.PORT ? Number(process.env.PORT) : 4100;
// Unset: listens on every interface, as needed inside a container.
const host = process.env.HOST || "0.0.0.0";

app.use(cors());
app.use(express.json());

app.use("/api/disc", discRouter);
app.use("/api/metadata", metadataRouter);
app.use("/api/rip", ripRouter);
app.use("/api/jobs", jobsRouter);

app.get("/api/health", (_req, res) => res.json({ ok: true }));

Promise.all([reconcileStaleJobs(), seedBuiltinProviders()])
  .catch((err) => console.error("[startup] failed", err))
  .finally(() => {
    app.listen(port, host, () => {
      console.log(`AutoRip backend listening on ${host}:${port}`);
    });
  });
