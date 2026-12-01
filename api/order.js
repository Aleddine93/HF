// Vercel serverless function: receives an order and emails it to the shop owner via Resend.
const CATALOG = {
  1: { n: "Suspension Aurora", p: 550 },
  2: { n: "Lustre Orion", p: 1330 },
  3: { n: "Lampe de table Halo", p: 285 },
  4: { n: "Lampe de bureau Noir", p: 230 },
  5: { n: "Lampadaire Atlas", p: 720 },
  6: { n: "Lampadaire arc Luna", p: 955 },
  7: { n: "Suspension globe Solis", p: 430 },
  8: { n: "Lampe de chevet Velvet", p: 345 },
};

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ message: "Méthode non autorisée." });
  }

  const { RESEND_API_KEY, ORDER_FROM_EMAIL } = process.env;
  const ORDER_TO_EMAIL = process.env.ORDER_TO_EMAIL || "get.enough11@gmail.com";
  if (!RESEND_API_KEY || !ORDER_TO_EMAIL) {
    console.error("Missing RESEND_API_KEY or ORDER_TO_EMAIL");
    return res.status(500).json({ message: "Configuration serveur incomplète." });
  }

  const body = req.body || {};
  const customer = body.customer || {};
  const name = String(customer.name || "").trim().slice(0, 120);
  const phone = String(customer.phone || "").trim().slice(0, 40);
  const address = String(customer.address || "").trim().slice(0, 400);
  const orderRef = String(body.orderRef || "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 40) || "HF-" + Date.now();

  if (!name || !phone || !address) {
    return res.status(400).json({ message: "Nom, téléphone et adresse requis." });
  }
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 50) {
    return res.status(400).json({ message: "Panier invalide." });
  }

  // Prices come from the server catalog, never from the browser.
  const lines = [];
  for (const it of body.items) {
    const product = CATALOG[it.id];
    const q = Number(it.quantity);
    if (!product || !Number.isInteger(q) || q < 1 || q > 99) {
      return res.status(400).json({ message: "Panier invalide." });
    }
    lines.push({ name: product.n, price: product.p, qty: q, sub: product.p * q });
  }
  const total = lines.reduce((s, l) => s + l.sub, 0);

  const rows = lines
    .map(
      (l) =>
        `<tr><td style="padding:6px 10px;border-bottom:1px solid #eee">${esc(l.name)}</td>` +
        `<td style="padding:6px 10px;border-bottom:1px solid #eee;text-align:center">${l.qty}</td>` +
        `<td style="padding:6px 10px;border-bottom:1px solid #eee;text-align:right">${l.price} TND</td>` +
        `<td style="padding:6px 10px;border-bottom:1px solid #eee;text-align:right">${l.sub} TND</td></tr>`
    )
    .join("");

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px">
      <h2 style="margin:0 0 4px">Nouvelle commande ${esc(orderRef)}</h2>
      <p style="color:#666;margin:0 0 16px">Reçue sur HF Électrique</p>
      <p><b>Client :</b> ${esc(name)}<br>
         <b>Téléphone :</b> <a href="tel:${esc(phone)}">${esc(phone)}</a><br>
         <b>Adresse :</b> ${esc(address).replace(/\n/g, "<br>")}</p>
      <table style="border-collapse:collapse;width:100%;font-size:14px">
        <tr style="background:#f5f5f5"><th style="padding:6px 10px;text-align:left">Produit</th><th>Qté</th><th style="text-align:right;padding:6px 10px">Prix</th><th style="text-align:right;padding:6px 10px">Sous-total</th></tr>
        ${rows}
      </table>
      <p style="font-size:18px;text-align:right"><b>Total : ${total} TND</b></p>
    </div>`;

  const text =
    `Nouvelle commande ${orderRef}\n\nClient: ${name}\nTéléphone: ${phone}\nAdresse: ${address}\n\n` +
    lines.map((l) => `- ${l.name} x${l.qty} = ${l.sub} TND`).join("\n") +
    `\n\nTotal: ${total} TND`;

  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: ORDER_FROM_EMAIL || "HF Électrique <onboarding@resend.dev>",
        to: [ORDER_TO_EMAIL],
        subject: `Nouvelle commande ${orderRef} – ${total} TND – ${name}`,
        html,
        text,
      }),
    });
    if (!r.ok) {
      console.error("Resend error:", r.status, await r.text());
      return res.status(502).json({ message: "Impossible d’envoyer la commande. Veuillez réessayer." });
    }
    return res.status(200).json({ ok: true, orderRef });
  } catch (err) {
    console.error(err);
    return res.status(502).json({ message: "Impossible d’envoyer la commande. Veuillez réessayer." });
  }
};
