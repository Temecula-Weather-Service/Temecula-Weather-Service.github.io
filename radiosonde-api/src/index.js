const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "https://temeculaweatherservice.com",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS }
  });
}

function finite(value, min, max) {
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return json({ ok: true, service: "TWS Radiosonde API", time: new Date().toISOString() });
    }

    if (url.pathname === "/ingest" && request.method === "POST") {
      const authorization = request.headers.get("Authorization") || "";
      if (!env.TELEMETRY_TOKEN || authorization !== `Bearer ${env.TELEMETRY_TOKEN}`) {
        return json({ ok: false, error: "Unauthorized" }, 401);
      }

      let body;
      try {
        body = await request.json();
      } catch {
        return json({ ok: false, error: "Request body must be valid JSON" }, 400);
      }

      const flightId = typeof body.flight_id === "string" ? body.flight_id.trim().slice(0, 48) : "";
      const sequence = Number(body.sequence);
      const timestamp = typeof body.timestamp === "string" ? body.timestamp : "";
      const parsedTime = Date.parse(timestamp);
      const latitude = finite(body.latitude, -90, 90);
      const longitude = finite(body.longitude, -180, 180);
      const temperature = finite(body.temperature_c, -120, 100);
      const pressure = finite(body.pressure_hpa, 0, 1200);
      const altitude = finite(body.altitude_m, -1000, 60000);
      const gas = body.gas_raw == null ? null : finite(body.gas_raw, -1e9, 1e9);
      const rssi = body.rssi_dbm == null ? null : finite(body.rssi_dbm, -200, 20);
      const snr = body.snr_db == null ? null : finite(body.snr_db, -50, 50);

      if (!flightId || !Number.isSafeInteger(sequence) || sequence < 0 ||
          !Number.isFinite(parsedTime) || latitude === null || longitude === null) {
        return json({ ok: false, error: "Required fields: flight_id, nonnegative integer sequence, ISO timestamp, latitude and longitude" }, 400);
      }

      try {
        const result = await env.DB.prepare(
          `INSERT OR IGNORE INTO telemetry
           (flight_id, sequence, timestamp, latitude, longitude, temperature_c, pressure_hpa, altitude_m, gas_raw, rssi_dbm, snr_db)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          flightId, sequence, new Date(parsedTime).toISOString(), latitude, longitude,
          temperature, pressure, altitude, gas, rssi, snr
        ).run();

        return json({ ok: true, inserted: result.meta.changes > 0 });
      } catch (error) {
        return json({ ok: false, error: "Database write failed" }, 500);
      }
    }

    if (url.pathname === "/latest" && request.method === "GET") {
      try {
        const row = await env.DB.prepare(
          "SELECT flight_id, sequence, timestamp, latitude, longitude, temperature_c, pressure_hpa, altitude_m, gas_raw, rssi_dbm, snr_db FROM telemetry ORDER BY timestamp DESC, id DESC LIMIT 1"
        ).first();
        const count = await env.DB.prepare("SELECT COUNT(*) AS count FROM telemetry").first();
        return json({ ok: true, latest: row || null, packet_count: count?.count || 0 });
      } catch {
        return json({ ok: false, error: "Database read failed" }, 500);
      }
    }

    if (url.pathname === "/history" && request.method === "GET") {
      const limit = Math.max(1, Math.min(500, Number.parseInt(url.searchParams.get("limit") || "240", 10) || 240));
      try {
        const result = await env.DB.prepare(
          "SELECT flight_id, sequence, timestamp, latitude, longitude, temperature_c, pressure_hpa, altitude_m, gas_raw, rssi_dbm, snr_db FROM telemetry ORDER BY timestamp DESC, id DESC LIMIT ?"
        ).bind(limit).all();
        return json({ ok: true, samples: (result.results || []).reverse() });
      } catch {
        return json({ ok: false, error: "Database read failed" }, 500);
      }
    }

    return json({ ok: false, error: "Not found" }, 404);
  }
};