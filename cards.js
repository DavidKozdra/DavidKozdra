"use strict";

const Cards = (() => {
    const themes = {
        midnight:   { name: "Midnight",    title: "#f4f2ff", icon: "#ad99ff", text: "#e4e6f2", bg: "#181927", secondary: "#5ad6c4" },
        radical:    { name: "Radical",     title: "#ff4284", icon: "#f8d847", text: "#a9fef7", bg: "#141321", secondary: "#ff4284" },
        tokyonight: { name: "Tokyo Night", title: "#82aaff", icon: "#ba9cff", text: "#8bdaff", bg: "#1a1b27", secondary: "#79d8fc" },
        light:      { name: "Light",       title: "#23253b", icon: "#6942df", text: "#353851", bg: "#ffffff", secondary: "#169685" },
        dark:       { name: "Dark",        title: "#ff79c6", icon: "#ffb86c", text: "#f8f8f2", bg: "#282a36", secondary: "#bd93f9" },
        gruvbox:    { name: "Gruvbox",     title: "#fabd2f", icon: "#fe8019", text: "#ebdbb2", bg: "#282828", secondary: "#b8bb26" },
        prussian:   { name: "Prussian",    title: "#ffffff", icon: "#4cdbff", text: "#dbeeff", bg: "#143656", secondary: "#ffcb6b" },
        monokai:    { name: "Monokai",     title: "#f92672", icon: "#a6e22e", text: "#f8f8f2", bg: "#272822", secondary: "#66d9ef" },
    };

    const icons = {
        github: "M9 22v-3.8c-4.1 1.4-4.1-2.1-6-2.6m12 6.4v-4.1a3.6 3.6 0 0 0-1-2.7c3.3-.4 6.8-1.6 6.8-7a5.4 5.4 0 0 0-1.4-3.7A5 5 0 0 0 19.3 1S18 1 15.5 2.4a13 13 0 0 0-7 0C6 1 4.7 1 4.7 1a5 5 0 0 0-.1 3.5 5.4 5.4 0 0 0-1.4 3.7c0 5.4 3.5 6.6 6.8 7a3.6 3.6 0 0 0-1 2.7V22",
        stars: "m12 2 3 6.4 7 1-5 5 .9 7-5.9-3.3-6.1 3.3 1.1-7-5-5 7-1Z",
        commits: "M2 12h5m10 0h5m-5 0a5 5 0 1 1-10 0 5 5 0 1 1 10 0",
        pulls: "M5 8v8m3 3a3 3 0 1 1-6 0 3 3 0 1 1 6 0M8 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0m14 14a3 3 0 1 1-6 0 3 3 0 1 1 6 0M19 16V9q0-4-4-4h-3m3-3-3 3 3 3",
        issues: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 10v4m-2-2h4",
        followers: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0m4-4a4 4 0 0 1 0 8m5 10v-2a4 4 0 0 0-3-3.9",
    };

    const metrics = [
        ["stars", "Stars on original repos"],
        ["commits", "Default branch commits"],
        ["pulls", "Pull requests opened"],
        ["issues", "Issues opened"],
        ["followers", "Followers"],
    ];

    const number = value => value.toLocaleString("en-US");
    const date = iso => new Date(iso).toLocaleDateString("en-US", {
        month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
    });
    const escape = text => String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

    // Keep every repository in the denominator, even if its language is unknown.
    function languageRows(data, style) {
        const colors = [style.icon, style.secondary, "#f5b662", "#f380a6", "#7ca7ff", "#a0abbc"];
        const rows = data.languages.filter(([name]) => name !== null);
        const unclassified = data.languages.find(([name]) => name === null);
        const limit = colors.length - (unclassified ? 1 : 0);
        if (rows.length > limit) {
            const rest = rows.splice(limit - 1);
            rows.push(["Other", rest.reduce((sum, [, value]) => sum + value, 0)]);
        }
        if (unclassified) rows.push(["Unclassified", unclassified[1]]);
        return rows.map(([label, value], index) => ({ label, value, color: colors[index] }));
    }

    function chart(segments, total, label, style) {
        const r = 58;
        const circumference = 2 * Math.PI * r;
        let offset = 0;
        const arcs = segments.filter(row => row.value).map(({ value, color }) => {
            const length = circumference * value / total;
            const arc = `<circle r="${r}" stroke="${color}" stroke-dasharray="${length} ${circumference}" stroke-dashoffset="-${offset}"/>`;
            offset += length;
            return arc;
        });
        return `<g transform="translate(439 157)">
    <g fill="none" stroke-width="14" transform="rotate(-90)">
      <circle r="${r}" stroke="${style.text}" opacity=".12"/>
      ${arcs.join("\n      ")}
    </g>
    <g text-anchor="middle">
      <text y="4" font-weight="700" font-size="${total < 1000 ? 35 : 21}" fill="${style.title}">${number(total)}</text>
      <text y="25" font-size="13" opacity=".85">${label}</text>
    </g>
  </g>`;
    }

    function icon(key, x, y, size, color) {
        return `<path transform="translate(${x} ${y}) scale(${size / 24})" d="${icons[key]}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
    }

    // Only validated hex values and known card types reach an externally linked SVG.
    const colorKeys = ["title", "icon", "text", "bg", "secondary"];
    function readOptions(params) {
        const style = { ...themes.midnight };
        for (const key of colorKeys) {
            const hex = params.get(key + "_color");
            if (/^[a-f\d]{6}$/i.test(hex)) style[key] = "#" + hex;
        }
        const kind = params.get("type") === "languages" ? "languages" : "stats";
        return { kind, style, icons: params.get("show_icons") !== "false" };
    }

    function imageUrl(origin, login, kind, style, showIcons) {
        const url = new URL("/api/card.svg", origin);
        url.searchParams.set("username", login);
        url.searchParams.set("type", kind);
        if (!showIcons) url.searchParams.set("show_icons", "false");
        for (const key of colorKeys) {
            if (style[key] !== themes.midnight[key]) url.searchParams.set(key + "_color", style[key].slice(1));
        }
        return url.href;
    }

    function render(data, kind, style, showIcons, origin) {
        const stats = kind === "stats";
        const rows = stats
            ? metrics.filter(([key]) => data[key] !== undefined).map(([key, label]) => ({ key, label, value: data[key] }))
            : languageRows(data, style);
        const segments = stats ? [
            { label: "Originals", value: data.originals, color: style.icon },
            { label: "Forks", value: data.repos - data.originals, color: style.secondary },
        ] : rows;
        const total = stats ? data.repos : data.originals;
        const unit = stats ? "Public repos" : "Non-fork repos";
        const heading = stats ? "Public GitHub stats" : "Public repos by primary language";
        const summary = [...(stats ? segments : []), ...rows].map(row => `${row.label} ${number(row.value)}`);
        const stamp = date(data.fetchedAt);
        const details = [`${unit} ${number(total)}`, ...summary];
        const description = `${heading} for ${data.login} on ${stamp}. ${details.join(", ")}.`;
        const spacing = rows.length > 5 ? 31 : 37;
        const entries = rows.map(({ key, label, value, color }, index) => {
            const y = 175 + (index - (rows.length - 1) / 2) * spacing;
            const marker = stats ? (showIcons ? icon(key, 28, y - 10, 20, style.icon) : "")
                : `<circle cx="37" cy="${y}" r="6" fill="${color}"/>`;
            const fit = label.length > 24 ? 'textLength="170" lengthAdjust="spacingAndGlyphs"' : "";
            const valueSize = value >= 1000000 ? 12 : value >= 100000 ? 14 : 17;
            return `${marker}
  <text x="${!stats || showIcons ? 61 : 28}" y="${y + 5}" font-size="15" ${fit}>${escape(label)}</text>
  <text x="305" y="${y + 6}" font-size="${valueSize}" text-anchor="end" font-weight="700">${number(value)}</text>`;
        });
        const forks = data.repos - data.originals;
        const legend = stats ? `<circle cx="354" cy="249" r="5" fill="${style.icon}"/>
  <text x="365" y="254">${number(data.originals)} original${data.originals === 1 ? "" : "s"}</text>
  <circle cx="466" cy="249" r="5" fill="${style.secondary}"/>
  <text x="477" y="254">${number(forks)} fork${forks === 1 ? "" : "s"}</text>`
            : '<text x="439" y="254" text-anchor="middle">By primary language</text>';
        const longName = data.login.replace(/[WM]/g, "WW").length > 17;
        const nameFit = longName ? 'textLength="274" lengthAdjust="spacingAndGlyphs"' : "";
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="285" viewBox="0 0 560 285" role="img" aria-labelledby="title desc">
  <title id="title">${heading} · ${escape(data.login)}</title>
  <desc id="desc">${escape(description)}</desc>
  <rect width="560" height="285" rx="18" fill="${style.bg}"/>
  <g font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" fill="${style.text}">
  ${showIcons ? icon("github", 26, 23, 26, style.title) : ""}
  <text x="${showIcons ? 64 : 28}" y="43" fill="${style.title}" font-weight="700" font-size="${longName ? 17 : 21}" ${nameFit}>${escape(data.login)}</text>
  <text x="532" y="42" text-anchor="end" opacity=".8" font-size="14">Public data · ${stamp}</text>
  <path d="M28 69H532M329 94V257" stroke="${style.text}" opacity=".15"/>
  ${entries.join("\n  ") || '<text x="28" y="180">No original repositories</text>'}
  ${chart(segments, total, stats ? unit : "Non-forks", style)}
  <g font-size="${total >= 1000 ? 11 : 13}">${legend}</g>
  </g>
</svg>`;
        const filename = `${data.login}-${kind}.svg`;
        const profile = `https://github.com/${data.login}`;
        const embed = src => `[![${heading} for ${data.login}](${src})](${profile})`;
        const markdown = embed("./" + filename);
        const live = origin && embed(imageUrl(origin, data.login, kind, style, showIcons));
        const text = `**[${data.login}](${profile}) · ${heading}** · ${stamp}\n\n${details.join(" · ")}`;
        return { svg, filename, description, markdown, text, live };
    }

    return { themes, render, date, readOptions };
})();

if (typeof module !== "undefined") module.exports = Cards;
