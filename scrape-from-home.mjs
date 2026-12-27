/**
 * Run this on your own computer, not on a server.
 * CarWale, OLX and Droom block the search server. They often answer a home connection.
 *
 *   node scrape-from-home.mjs
 *
 * It writes home-listings.json next to this file. It does not hide from the sites
 * and it does not solve a block. If a site still says 403, your PC cannot open it either.
 */
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const pages = [
  ["CarWale", "https://www.carwale.com/used/bmw/"],
  ["CarWale", "https://www.carwale.com/used/mercedes-benz/"],
  ["OLX", "https://www.olx.in/cars_c84"],
  ["Droom", "https://www.droom.in/search?category=car"],
];

const out = [];
for (const [source, url] of pages) {
  try {
    const res = await fetch(url, {
      headers: { "user-agent": UA, accept: "text/html", "accept-language": "en-IN,en;q=0.9" },
      redirect: "follow",
    });
    const html = await res.text();
    console.log(source, res.status, html.length, url);
    out.push({ source, url, status: res.status, bytes: html.length });
  } catch (err) {
    console.log(source, "failed", err.message, url);
    out.push({ source, url, status: 0, error: err.message });
  }
}

const { writeFile } = await import("node:fs/promises");
await writeFile(new URL("./home-listings.json", import.meta.url), JSON.stringify(out, null, 2));
console.log("Wrote home-listings.json");
