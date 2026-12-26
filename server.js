"use strict";

// Optional same-origin server for browsers that cannot reach GitHub Search.
// Run with "node server.js". Serve behind HTTPS to enable live README links.
const { createServer } = require("node:http");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const GitHub = require("./github.js");
const Cards = require("./cards.js");

const files = new Map();
for (const name of ["editor.html", "styles.css", "github.js", "cards.js", "snapshot.js", "script.js"]) {
    const mime = { html: "text/html", css: "text/css", js: "text/javascript" }[name.split(".").pop()];
    let body = readFileSync(join(__dirname, name), "utf8");
    if (name === "editor.html") body = body.replace('<html lang="en">', '<html lang="en" data-server>');
    files.set("/" + name, { mime, body });
}

function createEditor(load = GitHub.load) {
    const snapshots = new Map();
    const pending = new Map();
    const cacheSeconds = 300;

    // Markdown renderers can request both cards at once. Share the same fetch
    // and timestamp, even on a cold cache. Refreshes bypass completed snapshots.
    async function getProfile(login, image) {
        const key = login.toLowerCase();
        if (pending.has(key)) return pending.get(key);
        const saved = snapshots.get(key);
        if (image && saved && Date.now() - Date.parse(saved.fetchedAt) < cacheSeconds * 1000) return saved;
        const request = load(login);
        pending.set(key, request);
        try {
            const data = await request;
            if (!data.warning) {
                snapshots.delete(key);
                if (snapshots.size >= 50) snapshots.delete(snapshots.keys().next().value);
                snapshots.set(key, data);
            }
            return data;
        } finally {
            pending.delete(key);
        }
    }

    return createServer(async (req, res) => {
        function send(status, mime, body, cache = "no-store") {
            res.writeHead(status, {
                "Content-Type": mime + "; charset=utf-8",
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": cache,
            });
            res.end(body);
        }
        if (req.method !== "GET" && req.method !== "HEAD") return send(405, "text/plain", "Use GET.");
        let login, params, image;
        try {
            const url = new URL(req.url, "http://localhost");
            const file = files.get(url.pathname === "/" ? "/editor.html" : url.pathname);
            if (file) return send(200, file.mime, file.body);
            image = url.pathname === "/api/card.svg";
            if (!image && url.pathname !== "/api/profile") return send(404, "text/plain", "Not found");
            params = url.searchParams;
            login = GitHub.username(params.get("username") || "");
        } catch {
            return send(400, "text/plain", "Enter a valid GitHub username.");
        }

        try {
            const data = await getProfile(login, image);
            if (!image) return send(200, "application/json", JSON.stringify(data));
            const { kind, style, icons } = Cards.readOptions(params);
            if (kind === "stats" && data.warning) return send(503, "text/plain", data.warning);
            const card = Cards.render(data, kind, style, icons);
            const age = Math.floor((Date.now() - Date.parse(data.fetchedAt)) / 1000);
            send(200, "image/svg+xml", card.svg, `public, max-age=${Math.max(0, cacheSeconds - age)}`);
        } catch (error) {
            send(502, "text/plain", error.message);
        }
    });
}

if (require.main === module) {
    const port = Number(process.env.PORT || 4173);
    const server = createEditor();
    server.listen(port, "127.0.0.1", () => console.log(`Card Studio at http://127.0.0.1:${server.address().port}/`));
}

module.exports = createEditor;
