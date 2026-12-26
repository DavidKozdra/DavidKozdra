"use strict";

const byId = id => document.getElementById(id);
const username = byId("username");
const generate = byId("generate");
const preview = byId("statsCard");
const code = byId("markdownCode");
const colors = document.querySelectorAll('input[type="color"]');
const tabs = document.querySelectorAll("[data-card]");
const copy = byId("copyCode");
const served = document.documentElement.hasAttribute("data-server");
const origin = served && location.protocol === "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
    ? location.origin : null;
if (origin) byId("format").add(new Option("Live image", "live"));
let data = savedProfile;
let request;
let kind = "stats";
let style;
let card;
let copyTimer;

function setStatus(state, message) {
    byId("status").dataset.state = state;
    byId("status").textContent = message;
}

function showCopyFeedback(success) {
    clearTimeout(copyTimer);
    copy.querySelector("use").setAttribute("href", success ? "#check" : "#copy");
    copy.querySelector("span").textContent = success ? "Copied" : "Copy";
    if (success) copyTimer = setTimeout(() => showCopyFeedback(false), 1800);
}

function render() {
    card = data && Cards.render(data, kind, style, byId("show_icons").checked, origin);
    const instructions = byId("instructions");
    instructions.replaceChildren();
    showCopyFeedback(false);
    byId("save").disabled = copy.disabled = !card || generate.disabled;
    byId("details").disabled = !card;
    byId("empty").hidden = Boolean(card);
    preview.hidden = !card;
    if (!card) {
        preview.removeAttribute("src");
        preview.alt = code.value = "";
        return;
    }
    preview.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(card.svg);
    preview.alt = card.description;
    if (origin) {
        const live = byId("format").querySelector('[value="live"]');
        live.disabled = !["ready", "loading"].includes(byId("status").dataset.state);
        if (live.disabled && live.selected) byId("format").value = "markdown";
    }
    const format = byId("format").value;
    code.value = card[format];
    code.style.height = "";
    if (code.scrollHeight > code.clientHeight) code.style.height = (code.scrollHeight + 2) + "px";
    if (format === "live") {
        instructions.textContent = "Paste this link into your README. The hosted card refreshes on request and may be cached.";
    } else if (format === "text") {
        instructions.textContent = "Paste this snapshot directly into your README. No image upload needed.";
    } else {
        const filename = document.createElement("code");
        filename.textContent = card.filename;
        instructions.append("Save ", filename, " beside your README.md, then paste this link.");
    }
}

function setTheme(theme) {
    document.querySelector(`[name="theme"][value="${theme}"]`).checked = true;
    style = { ...Cards.themes[theme] };
    for (const picker of colors) {
        picker.value = picker.nextElementSibling.value = style[picker.dataset.key];
    }
    byId("colorMessage").textContent = "";
    render();
}

for (const [key, theme] of Object.entries(Cards.themes)) {
    const label = document.createElement("label");
    label.innerHTML = `<input type="radio" name="theme" value="${key}">
        <span class="swatch" style="background:${theme.bg}">
            <i style="background:${theme.title}"></i><i style="background:${theme.icon}"></i><i style="background:${theme.secondary}"></i>
        </span><span>${theme.name}</span>`;
    byId("palettes").append(label);
}
byId("theme").addEventListener("change", event => setTheme(event.target.value));
for (const picker of colors) {
    const hex = picker.nextElementSibling;
    const key = picker.dataset.key;
    picker.addEventListener("input", () => {
        style[key] = hex.value = picker.value;
        byId("colorMessage").textContent = "";
        render();
    });
    hex.addEventListener("input", () => {
        if (/^#?[\da-f]{6}$/i.test(hex.value)) {
            picker.value = "#" + hex.value.replace("#", "");
            style[key] = picker.value;
            byId("colorMessage").textContent = "";
            render();
        } else {
            byId("colorMessage").textContent = "Enter a six-digit color such as #AD99FF.";
        }
    });
    hex.addEventListener("blur", () => {
        hex.value = picker.value;
        byId("colorMessage").textContent = "";
    });
    hex.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            hex.blur();
        }
    });
}
byId("reset").addEventListener("click", () => {
    byId("show_icons").checked = true;
    setTheme("midnight");
});
byId("show_icons").addEventListener("change", render);
byId("format").addEventListener("change", render);
for (const tab of tabs) {
    tab.addEventListener("click", () => {
        kind = tab.dataset.card;
        for (const button of tabs) button.setAttribute("aria-pressed", String(button === tab));
        render();
    });
}

function setLoadButton(dirty, busy = false) {
    generate.disabled = busy;
    byId("statsPreview").setAttribute("aria-busy", String(busy));
    generate.classList.toggle("dirty", dirty);
    generate.title = dirty ? "Load GitHub data" : "Refresh GitHub data";
    generate.setAttribute("aria-label", generate.title);
    generate.querySelector("use").setAttribute("href", dirty ? "#arrow" : "#refresh");
}

// Never allow an edit, failure, or late response to pair two different accounts.
username.addEventListener("input", () => {
    request?.abort();
    data = null;
    setLoadButton(true);
    byId("accountMessage").textContent = "";
    byId("empty").textContent = "Enter a username and press Enter to load a card.";
    setStatus("idle", "Waiting for account");
    render();
});

async function loadProfile(login, signal) {
    if (!served) return GitHub.load(login, { signal });
    const url = "/api/profile?username=" + encodeURIComponent(GitHub.username(login));
    const response = await fetch(url, { signal, cache: "no-store" });
    if (!response.ok) throw new Error(await response.text());
    return response.json();
}

async function refresh() {
    request?.abort();
    const current = new AbortController();
    request = current;
    byId("accountMessage").textContent = "";
    const login = username.value;
    const previous = data || savedProfile;
    if (data && data.login.toLowerCase() !== login.trim().replace(/^@/, "").toLowerCase()) data = null;
    setLoadButton(false, true);
    setStatus("loading", "Checking GitHub…");
    byId("empty").textContent = "Loading GitHub data…";
    render();
    try {
        const result = await loadProfile(login, current.signal);
        if (current.signal.aborted) return;
        data = result;
        username.value = data.login;
        const time = new Date(data.fetchedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
        if (data.warning) {
            const fields = { pulls: "pull requests", issues: "issues", commits: "commits" };
            const missing = Object.keys(fields).filter(key => data[key] === undefined).map(key => fields[key]);
            setStatus("saved", "Partial data · Missing " + missing.join(", "));
            byId("accountMessage").textContent = !served && data.searchUnavailable
                ? "Your browser couldn’t load every count. See “How it works” for the local server option."
                : data.warning;
        } else {
            setStatus("ready", `Updated from GitHub at ${time}`);
        }
    } catch (error) {
        if (current.signal.aborted) return;
        byId("accountMessage").textContent = error.message;
        if (previous.login.toLowerCase() === login.trim().replace(/^@/, "").toLowerCase()) {
            data = previous;
            setStatus("saved", `Saved snapshot · ${Cards.date(data.fetchedAt)}`);
        } else {
            data = null;
            setStatus("error", "No data available");
            byId("empty").textContent = error.message;
        }
    } finally {
        if (!current.signal.aborted) {
            setLoadButton(!data);
            render();
        }
    }
}

byId("statsForm").addEventListener("submit", event => {
    event.preventDefault();
    refresh();
});

byId("save").addEventListener("click", () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([card.svg], { type: "image/svg+xml;charset=utf-8" }));
    link.download = card.filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});
copy.addEventListener("click", async () => {
    const value = code.value;
    try {
        await navigator.clipboard.writeText(value);
        if (value === code.value) showCopyFeedback(true);
    } catch {
        if (value !== code.value) return;
        code.select();
        byId("instructions").textContent = "Clipboard unavailable. Use your device’s Copy command on the selected Markdown.";
    }
});

function showGuide(event) {
    const details = event.currentTarget.id === "details";
    byId("guideTitle").textContent = details ? "GitHub data" : "How it works";
    byId("help").hidden = details;
    byId("serverHelp").hidden = served;
    const urls = GitHub.sources(data?.login || savedProfile.login);
    const list = byId("sources");
    list.replaceChildren();
    const tally = key => data?.[key]?.toLocaleString("en-US") ?? "Unavailable";
    const breakdown = data?.languages.map(([language, n]) => `${language ?? "Unclassified"} ${n}`).join(" · ");
    const entries = [
        ["profile", "Public repositories", tally("repos"), "All public repositories owned by this account, including forks."],
        ["repos", "Original repositories", tally("originals"), "Public repositories after excluding forks. Archived projects count too."],
        ["repos", "Stars earned", tally("stars"), "Total stars received across all original repositories."],
        ["profile", "Followers", tally("followers"), "The publicly visible follower count. GitHub reports zero for private profiles."],
        ["pulls", "Pull requests", tally("pulls"), "Public pull requests opened by the account, including closed and merged ones."],
        ["issues", "Issues", tally("issues"), "Open and closed public issues filed by the account. Pull requests are excluded."],
        ["commits", "Commits", tally("commits"), "Public commits GitHub Search attributes to this author on default branches. This can differ from the contribution calendar."],
        ["repos", "Primary languages", "", "Every original repository counts once. Unclassified means GitHub reports no language. Other groups the remaining languages."],
    ];
    for (const [source, title, value, explanation] of entries) {
        const term = document.createElement("dt");
        const link = document.createElement("a");
        link.href = urls[source];
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = title;
        term.append(link);
        if (data) term.append(value);
        const detail = document.createElement("dd");
        detail.textContent = explanation;
        list.append(term, detail);
    }
    if (breakdown) {
        const totals = document.createElement("dd");
        totals.textContent = breakdown;
        list.append(totals);
    }
    byId("asOf").textContent = data
        ? `@${data.login} · Retrieved ${new Date(data.fetchedAt).toUTCString()}`
        : `Source links show the example account @${savedProfile.login}.`;
    byId("guide").showModal();
    byId("guide").scrollTop = 0;
}
byId("about").addEventListener("click", showGuide);
byId("details").addEventListener("click", showGuide);
setTheme("midnight");
refresh();
