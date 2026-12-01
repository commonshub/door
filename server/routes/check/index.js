/**
 * Check route - GET /check
 * Returns door status (open/closed) for physical door hardware
 */
export default function registerCheckRoute(app, dependencies) {
  const { isDoorOpen, hardware } = dependencies;

  app.get("/check", (req, res) => {
    const ip = req.headers["x-forwarded-for"] || req.connection.remoteAddress;
    hardware.record({ ip, userAgent: req.headers["user-agent"] });

    if (isDoorOpen()) {
      res.status(200).send("open");
    } else {
      res.status(403).send("closed"); // Forbidden if door is closed
    }
  });
}
