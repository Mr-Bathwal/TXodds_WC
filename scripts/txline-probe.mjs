// =====================================================================================
// FILE: scripts/txline-probe.mjs  -  DEV SCRIPT (run with `node scripts/txline-probe.mjs`): what
// data does the free World Cup tier of TxLINE actually serve?
// =====================================================================================
// KEYWORDS: ES module with top-level await, axios instance with two auth headers (guest JWT
// 'Authorization: Bearer' + 'X-Api-Token' API token), reads credentials from a local git-ignored
// JSON file (scripts/.txline-creds.json, created by txline-signup.mjs), prints a summary - NOT part
// of the web app.
// Probe what real data the free World Cup tier serves: competitions, and
// odds + scores for an actual fixture.
// Node built-ins + axios (HTTP client).
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import axios from "axios";

// ES modules have no __dirname, so rebuild it from import.meta.url.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Read the saved credentials (host + API token). This file is in .gitignore and must never be
// committed.
const cred = JSON.parse(fs.readFileSync(path.join(__dirname, ".txline-creds.json"), "utf8"));
const { host, apiToken } = cred;

// Ask TxLINE for a short-lived guest JWT (POST /auth/guest/start, no body).
const jwt = (await axios.post(`${host}/auth/guest/start`)).data.token;
// axios instance: base URL, 25 s timeout, and both auth headers on every request.
const api = axios.create({ baseURL: host, timeout: 25000, headers: { Authorization: `Bearer ${jwt}`, "X-Api-Token": apiToken } });

// Download the full fixtures snapshot.
const all = (await api.get("/api/fixtures/snapshot")).data;
console.log("Total fixtures:", all.length);
// Count fixtures per competition (object keyed 'Competition (id N)').
const byComp = {};
for (const f of all) byComp[`${f.Competition} (id ${f.CompetitionId})`] = (byComp[`${f.Competition} (id ${f.CompetitionId})`] || 0) + 1;
console.log("Competitions:", JSON.stringify(byComp, null, 1));

// Find a World Cup fixture if present, else any soccer fixture.
// Prefer a World Cup fixture, otherwise use the first one.
const wc = all.find((f) => /world cup/i.test(f.Competition)) || all[0];
console.log("\nProbe fixture:", wc.Participant1, "vs", wc.Participant2, "| comp:", wc.Competition, "| id:", wc.FixtureId, "| start:", new Date(wc.StartTime).toISOString());

// Probe the odds and scores snapshot endpoints for that fixture.
for (const ep of [`/api/odds/snapshot/${wc.FixtureId}`, `/api/scores/snapshot/${wc.FixtureId}`]) {
  // try/catch so one failing endpoint doesn't stop the probe.
  try {
    const r = await api.get(ep);
    console.log(`\n${ep} → OK`);
    // Print the first 1100 characters of the JSON.
    console.log(JSON.stringify(r.data, null, 1).slice(0, 1100));
  } catch (e) {
    console.log(`\n${ep} → ERROR ${e.response?.status || ""} ${JSON.stringify(e.response?.data || e.message).slice(0, 160)}`);
  }
}
console.log("\nDONE");
