// Vercel serverless function: /api/review
// Saves a customer review in the Supabase table "reviews".
// It then appears in "Avis de nos clients" on the home page.
// Environment variables (Vercel): SUPABASE_URL, SUPABASE_ANON_KEY

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ message: "Method not allowed" });
  }

  const sbUrl = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const sbKey = process.env.SUPABASE_ANON_KEY;
  if (!sbUrl || !sbKey) {
    return res.status(500).json({ message: "Review service is not configured." });
  }

  try {
    const b = req.body || {};
    const clean = (v, max) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max);

    // Honeypot: real visitors leave this hidden field empty. Bots fill it.
    if (clean(b.website, 100)) return res.status(200).json({ success: true });

    const rating = Math.round(Number(b.rating));
    const row = {
      author: clean(b.author, 60),
      rating,
      comment: String(b.comment == null ? "" : b.comment).trim().slice(0, 500)
    };

    if (!row.author || !row.comment || !(rating >= 1 && rating <= 5)) {
      return res.status(400).json({ message: "Please fill in your name, a rating and your review." });
    }

    const headers = {
      apikey: sbKey,
      "Content-Type": "application/json",
      Prefer: "return=minimal"
    };
    if (sbKey.startsWith("eyJ")) headers.Authorization = "Bearer " + sbKey;

    const r = await fetch(sbUrl + "/rest/v1/reviews", {
      method: "POST",
      headers,
      body: JSON.stringify(row)
    });
    if (!r.ok) {
      console.error("Supabase insert failed:", r.status, await r.text());
      return res.status(502).json({ message: "Could not save your review." });
    }
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("Review API error:", error);
    return res.status(500).json({ message: "Unexpected review service error." });
  }
};
