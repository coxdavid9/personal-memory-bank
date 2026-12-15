const token = () => process.env.CLEAR_ROOTS_QUEUE_TOKEN || "";
const endpoint = "https://theclearcfo.com/api/clear-roots-queue";

function registerQueue(app, { isAuthenticated, pool, executeSkill }) {
  async function proxy(req, res) {
    res.set("Cache-Control", "private, no-store");
    if (!process.env.PERSONAL_AGENT_PASSWORD || !process.env.PERSONAL_AGENT_SESSION_SECRET || !isAuthenticated(req))
      return res.status(401).json({ error: "Sign in to view inquiries." });
    if (req.method === "PATCH" && (!req.is("application/json") || req.get("Sec-Fetch-Site") === "cross-site"))
      return res.status(403).json({ error: "Open the inquiry queue in Jarvis." });
    if (!token()) return res.status(503).json({ error: "Clear Roots connection not configured." });
    const offset = Number(req.query.offset || 0);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000)
      return res.status(400).json({ error: "Invalid page." });
    try {
      const result = await executeSkill(req.method === "GET" ? "clear_roots_queue_read" : "clear_roots_queue_update", {}, {
        pool,
        execute: async () => {
          const upstream = await fetch(endpoint + "?offset=" + offset, {
            method: req.method,
            headers: { Authorization: "Bearer " + token(), "Content-Type": "application/json" },
            ...(req.method === "PATCH" ? { body: JSON.stringify(req.body) } : {}),
            signal: AbortSignal.timeout(12000),
          });
          return { status: upstream.status, body: await upstream.json() };
        },
      });
      if (!result?.status) return res.status(403).json({ error: "Queue operation unavailable." });
      return res.status(result.status === 401 ? 503 : result.status).json(result.body);
    } catch {
      return res.status(503).json({ error: "Clear Roots inquiry queue temporarily unavailable." });
    }
  }
  app.get("/api/clear-roots/inquiries", proxy);
  app.patch("/api/clear-roots/inquiries", proxy);
}
module.exports = { registerQueue };
