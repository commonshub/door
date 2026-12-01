/**
 * Status routes
 * - GET /status.json : machine-readable state of the door board and its outages
 * - GET /status      : human-readable HTML status incl. git version
 */
import { generateStatusPage } from "./status.html.js";

export default function registerStatusRoute(app, dependencies) {
  const { hardware, gitInfo } = dependencies;

  app.get("/status.json", (req, res) => {
    res.json(hardware.snapshot());
  });

  app.get("/status", (req, res) => {
    res
      .status(200)
      .header("content-type", "text/html")
      .send(generateStatusPage(hardware.snapshot(), gitInfo));
  });
}
