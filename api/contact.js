// Vercel serverless function: /api/contact
// Saves the contact form message in the Supabase table "messages".
// Environment variables (Vercel): SUPABASE_URL, SUPABASE_ANON_KEY

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ message: "Method not allowed" });
  }

  const sbUrl = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const sbKey = process.env.SUPABASE_ANON_KEY;
  if (!sbUrl || !sbKey) {
    return res.status(500).json({ message: "Contact service is not configured." });
  }

  try {
    const b = req.body || {};
    const clean = (v, max) => String(v == null ? "" : v).trim().slice(0, max);

    const row = {
      first_name: clean(b.firstName, 80),
      last_name: clean(b.lastName, 80),
      country: clean(b.country, 80),
      phone: clean(b.phone, 40),
      email: clean(b.email, 160),
      inquiry_type: clean(b.type, 30),
      message: clean(b.message, 2000),
      newsletter: b.newsletter === true
    };

    if (!row.first_name || !row.last_name || !row.message ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) {
      return res.status(400).json({ message: "Please fill in the required fields." });
    }

    const headers = {
      apikey: sbKey,
      "Content-Type": "application/json",
      Prefer: "return=minimal"
    };
    if (sbKey.startsWith("eyJ")) headers.Authorization = "Bearer " + sbKey;

    const r = await fetch(sbUrl + "/rest/v1/messages", {
      method: "POST",
      headers,
      body: JSON.stringify(row)
    });
    if (!r.ok) {
      console.error("Supabase insert failed:", r.status, await r.text());
      return res.status(502).json({ message: "Could not save your message." });
    }
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("Contact API error:", error);
    return res.status(500).json({ message: "Unexpected contact service error." });
  }
};
