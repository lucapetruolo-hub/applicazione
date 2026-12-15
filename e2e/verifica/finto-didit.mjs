#!/usr/bin/env node
// Finto Didit per le prove nel browser della verifica dell'identità
// (docs/changelog/2026-12-11-motivo-e-coda-verifica-a-mano.md). Risponde come
// l'API v3 di Didit alle tre chiamate del sito (nuova sessione, esito,
// cancellazione) e mostra una pagina al posto di quella di Didit. Le prove
// decidono l'esito con POST /prova/<id> e poi mandano il webhook firmato.
// L'API lo usa solo con E2E_DIDIT_URL su localhost (identity-provider-env.ts).
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

const PORT = Number(process.env.FINTO_DIDIT_PORT ?? 3019);
const BASE = `http://localhost:${PORT}`;
/** @type {Map<string, { workflow_id: string; vendor_data: string; callback: string; status: string; reviews: unknown[]; id_verifications: unknown[]; deleted: boolean }>} */
const sessions = new Map();

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "Content-Type": type });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}

async function readJson(req) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", BASE);
    const path = url.pathname;
    if (path === "/health") return send(res, 200, { ok: true });

    if (req.method === "POST" && path === "/v3/session/") {
      if (!req.headers["x-api-key"]) return send(res, 401, { detail: "manca la chiave" });
      const body = await readJson(req);
      const id = randomUUID();
      sessions.set(id, { workflow_id: body.workflow_id, vendor_data: body.vendor_data, callback: body.callback, status: "Not Started", reviews: [], id_verifications: [], deleted: false });
      return send(res, 201, { session_id: id, url: `${BASE}/sessione/${id}` });
    }

    // Elenco dei flussi (controllo all'avvio dell'API): i due delle prove, pubblicati.
    if (req.method === "GET" && path === "/v3/workflows/") {
      const flow = (id) => ({ uuid: id, workflow_id: id, workflow_label: id, status: "published", is_archived: false, version: 1 });
      return send(res, 200, { count: 2, next: null, previous: null, results: [flow("flusso-selfie"), flow("flusso-a-mano")] });
    }

    let match = /^\/v3\/session\/([\w-]+)\/decision\/$/.exec(path);
    if (req.method === "GET" && match) {
      const s = sessions.get(match[1]);
      if (!s) return send(res, 404, { detail: "sessione non trovata" });
      return send(res, 200, { session_id: match[1], status: s.status, workflow_id: s.workflow_id, vendor_data: s.vendor_data, reviews: s.reviews, id_verifications: s.id_verifications });
    }

    // Decisione presa in Admin (PATCH update-status): cambia l'esito e la scrive nel registro.
    match = /^\/v3\/session\/([\w-]+)\/update-status\/$/.exec(path);
    if (req.method === "PATCH" && match) {
      const s = sessions.get(match[1]);
      if (!s) return send(res, 404, { detail: "sessione non trovata" });
      const body = await readJson(req);
      if (!["Approved", "Declined"].includes(body.new_status)) return send(res, 400, { detail: "stato non valido" });
      s.status = body.new_status;
      s.reviews.push({ user: "admin", new_status: body.new_status, comment: body.comment ?? "", created_at: new Date().toISOString() });
      return send(res, 200, { session_id: match[1] });
    }

    match = /^\/v3\/session\/([\w-]+)\/delete\/$/.exec(path);
    if (req.method === "DELETE" && match) {
      const s = sessions.get(match[1]);
      if (s) s.deleted = true;
      return send(res, s ? 200 : 404, {});
    }

    // Pagina al posto di quella di Didit: si torna al sito come dopo aver caricato il documento.
    match = /^\/sessione\/([\w-]+)$/.exec(path);
    if (req.method === "GET" && match) {
      const s = sessions.get(match[1]);
      if (!s) return send(res, 404, "Sessione non trovata", "text/html; charset=utf-8");
      s.status = "In Progress";
      return send(
        res,
        200,
        `<!doctype html><html lang="it"><meta charset="utf-8"><title>Finto Didit</title><h1>Finto Didit</h1><p>Flusso: ${escape(s.workflow_id)}</p><a href="${escape(s.callback)}">Torna al sito</a></html>`,
        "text/html; charset=utf-8",
      );
    }

    // Solo per le prove: leggere e decidere l'esito della sessione.
    match = /^\/prova\/([\w-]+)$/.exec(path);
    if (match) {
      const s = sessions.get(match[1]);
      if (!s) return send(res, 404, { detail: "sessione non trovata" });
      if (req.method === "POST") Object.assign(s, await readJson(req));
      return send(res, 200, { session_id: match[1], ...s });
    }

    send(res, 404, { detail: "non c'è" });
  } catch (error) {
    send(res, 500, { detail: String(error) });
  }
}).listen(PORT, () => console.log(`Finto Didit su ${BASE}`));
