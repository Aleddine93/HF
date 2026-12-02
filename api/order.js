// Vercel serverless function: /api/order
// Prices come from the Supabase database, never from the browser.
// Environment variables (Vercel): GOOGLE_SCRIPT_URL, ORDER_SECRET, SUPABASE_URL, SUPABASE_ANON_KEY

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ message: "Method not allowed" });
  }

  const scriptUrl = process.env.GOOGLE_SCRIPT_URL;
  const secret = process.env.ORDER_SECRET;
  const sbUrl = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const sbKey = process.env.SUPABASE_ANON_KEY;

  if (!scriptUrl || !secret || !sbUrl || !sbKey) {
    return res.status(500).json({ message: "Order service is not configured." });
  }

  try {
    const body = req.body || {};
    const customer = body.customer || {};
    const items = body.items;

    const name = String(customer.name || "").trim();
    const phone = String(customer.phone || "").trim();
    const address = String(customer.address || "").trim();

    if (!name || !phone || !address || name.length > 120 ||
        phone.length > 40 || address.length > 500) {
      return res.status(400).json({ message: "Please provide valid customer details." });
    }

    if (!Array.isArray(items) || items.length < 1 || items.length > 15) {
      return res.status(400).json({ message: "Invalid order items." });
    }

    // 1) Check the shape of every item (integers only, no duplicates)
    const seen = new Set();
    const wanted = [];
    for (const item of items) {
      const id = Number(item && item.id);
      const quantity = Number(item && item.quantity);
      if (!Number.isInteger(id) || id < 1 || !Number.isInteger(quantity) ||
          quantity < 1 || quantity > 50 || seen.has(id)) {
        return res.status(400).json({ message: "Invalid product or quantity." });
      }
      seen.add(id);
      wanted.push({ id, quantity });
    }

    // 2) Read the real name and price of these products from the database
    const headers = { apikey: sbKey };
    if (sbKey.startsWith("eyJ")) headers.Authorization = "Bearer " + sbKey;
    const ids = wanted.map(w => w.id).join(",");
    const dbRes = await fetch(
      sbUrl + "/rest/v1/products?select=id,name,price&active=eq.true&id=in.(" + ids + ")",
      { headers }
    );
    if (!dbRes.ok) {
      console.error("Supabase read failed:", dbRes.status);
      return res.status(502).json({ message: "Could not verify products. Please try again." });
    }
    const rows = await dbRes.json();
    const catalog = new Map(rows.map(r => [Number(r.id), r]));

    // 3) Build the verified order
    const verifiedItems = [];
    for (const w of wanted) {
      const product = catalog.get(w.id);
      if (!product) {
        return res.status(400).json({ message: "A product in your cart is no longer available." });
      }
      const unitPrice = Number(product.price);
      verifiedItems.push({
        id: w.id,
        name: String(product.name),
        quantity: w.quantity,
        unitPrice,
        lineTotal: Math.round(unitPrice * w.quantity * 100) / 100
      });
    }

    const payload = {
      secret,
      orderRef: String(body.orderRef || "").slice(0, 80),
      customer: { name, phone, address },
      items: verifiedItems
    };

    const upstream = await fetch(scriptUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      redirect: "follow"
    });

    const text = await upstream.text();
    let result = {};
    try { result = JSON.parse(text); } catch (_) {}

    if (!upstream.ok || result.success !== true) {
      console.error("Apps Script order email failed:", upstream.status, result);
      return res.status(502).json({ message: "Could not send order notification. Please try again." });
    }

    return res.status(200).json({ success: true, orderRef: payload.orderRef });
  } catch (error) {
    console.error("Order API error:", error);
    return res.status(500).json({ message: "Unexpected order service error." });
  }
};
