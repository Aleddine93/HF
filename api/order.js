// Vercel serverless function: /api/order
// Keep ORDER_SECRET and GOOGLE_SCRIPT_URL in Vercel Environment Variables.
const PRODUCTS = {
  1: { name: "Suspension Aurora", price: 550 },
  2: { name: "Lustre Orion", price: 1330 },
  3: { name: "Lampe de table Halo", price: 285 },
  4: { name: "Lampe de bureau Noir", price: 230 },
  5: { name: "Lampadaire Atlas", price: 720 },
  6: { name: "Lampadaire arc Luna", price: 955 },
  7: { name: "Suspension globe Solis", price: 430 },
  8: { name: "Lampe de chevet Velvet", price: 345 }
};

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ message: "Method not allowed" });
  }

  const scriptUrl = process.env.GOOGLE_SCRIPT_URL;
  const secret = process.env.ORDER_SECRET;

  if (!scriptUrl || !secret) {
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

    const seen = new Set();
    const verifiedItems = [];

    for (const item of items) {
      const id = Number(item && item.id);
      const quantity = Number(item && item.quantity);
      const product = PRODUCTS[id];

      if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > 50 || seen.has(id)) {
        return res.status(400).json({ message: "Invalid product or quantity." });
      }

      seen.add(id);
      verifiedItems.push({
        id,
        name: product.name,
        quantity,
        unitPrice: product.price,
        lineTotal: product.price * quantity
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
