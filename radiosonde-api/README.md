# TWS Radiosonde API

Cloudflare Worker + D1 backend for the public radiosonde dashboard.

## Endpoints

- `GET /health` — service health
- `POST /ingest` — authenticated ground-station telemetry upload
- `GET /latest` — most recent sample and total stored packet count
- `GET /history?limit=240` — recent samples, oldest first

## Ingest JSON

```json
{
  "flight_id": "TWS-2026-001",
  "sequence": 42,
  "timestamp": "2026-12-29T18:30:00.000Z",
  "latitude": 33.4936,
  "longitude": -117.1484,
  "temperature_c": 18.4,
  "pressure_hpa": 982.4,
  "altitude_m": 1250,
  "gas_raw": 125,
  "rssi_dbm": -98,
  "snr_db": 9
}
```

The ground station must send `Authorization: Bearer <TELEMETRY_TOKEN>`.
Never put the ingest token in the public website JavaScript.

## Deploy

1. Install Node.js and Wrangler: `npm install -g wrangler`
2. Authenticate: `wrangler login`
3. Create the database: `wrangler d1 create tws-radiosonde`
4. Copy the returned database ID into `wrangler.jsonc`.
5. Initialize the schema: `wrangler d1 execute tws-radiosonde --remote --file=./schema.sql`
6. Set an unpredictable ingest token: `wrangler secret put TELEMETRY_TOKEN`
7. Deploy: `wrangler deploy`

The configured route uses the existing Cloudflare zone for `temeculaweatherservice.com`. Ensure the account has that zone and the API hostname is available for the Worker route.

The dashboard polls the API every two seconds. Public read endpoints contain telemetry only; only the ground station can write.
