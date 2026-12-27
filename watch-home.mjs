/**
 * Run this on your Mac, inside a clone of marque-live.
 * It reads CarWale and OLX from your connection, then pushes home-cars.json.
 * The live page picks that file up. Leave the window open.
 *
 *   gh auth login
 *   gh repo clone kyonaracom-ui/marque-live
 *   cd marque-live
 *   node watch-home.mjs
 */
import { readFile, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const pages = [
  ["CarWale", "https://www.carwale.com/used/bmw/"],
  ["CarWale", "https://www.carwale.com/used/mercedes-benz/"],
  ["CarWale", "https://www.carwale.com/used/land-rover/"],
  ["CarWale", "https://www.carwale.com/used/porsche/"],
  ["OLX", "https://www.olx.in/cars_c84?q=bmw"],
  ["OLX", "https://www.olx.in/cars_c84?q=mercedes"],
  ["OLX", "https://www.olx.in/cars_c84?q=range%20rover"],
  ["OLX", "https://www.olx.in/cars_c84?q=porsche"],
];
const rules = [
  ["BMW", "X5", /\bx5\b/i],
  ["BMW", "X3", /\bx3\b/i],
  ["BMW", "M340i", /m340/i],
  ["BMW", "i5 LWB", /\bi5\b/i],
  ["BMW", "5 Series LWB", /5[\s-]?series|530li/i],
  ["BMW", "3 Series", /3[\s-]?series|\b3[23]0/i],
  ["Mercedes-Benz", "AMG A45 S", /a[\s-]?45/i],
  ["Mercedes-Benz", "AMG C 43", /c[\s-]?43/i],
  ["Mercedes-Benz", "AMG GLA 35", /gla[\s-]*(35|amg)|amg[\s-]*gla/i],
  ["Mercedes-Benz", "GLC", /\bglc\b/i],
  ["Mercedes-Benz", "E-Class", /e-class|e class|\be[\s-]?(200|220|300|350|450)\b/i],
  ["Range Rover", "Defender", /defender/i],
  ["Range Rover", "Range Rover Velar", /velar/i],
  ["Range Rover", "Range Rover Evoque", /evoque/i],
  ["Porsche", "Macan", /macan/i],
];

function modelOf(text) {
  for (const [brand, model, re] of rules) {
    if (!re.test(text)) continue;
    if ((model === "GLC" || model === "Macan") && /electric/i.test(text)) return [brand, `${model} Electric`];
    return [brand, model];
  }
  return null;
}

function fromText(source, html, pageUrl) {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#8377;/g, " ")
    .replace(/\s+/g, " ");
  const re =
    /(20[1-2]\d)\s+(.{8,160}?)\s+(\d{1,3}(?:,\d{3})+|\d{3,6})\s*kms?\b.{0,80}?(?:₹|rs\.?)\s*([\d.]+)\s*(lakh|crore)/gi;
  const cars = [];
  for (const match of text.matchAll(re)) {
    const title = match[2].replace(/\s+/g, " ").trim();
    const hit = modelOf(`${title} ${match[0]}`);
    if (!hit) continue;
    const km = Number(match[3].replace(/,/g, ""));
    let price = Number(match[4]);
    if (/crore/i.test(match[5])) price *= 100;
    const year = Number(match[1]);
    if (year < 2020 || year > 2026 || km > 40000 || price > 40 || price < 8) continue;
    cars.push({
      source,
      brand: hit[0],
      model: hit[1],
      title: `${year} ${title}`.replace(/\s+/g, " "),
      year,
      km,
      priceLakh: price,
      city: "",
      fuel: "",
      url: pageUrl,
      awd: /4matic|xdrive|awd|4x4|4wd|quattro/i.test(title),
    });
  }
  return cars;
}

async function readHome() {
  try {
    const data = JSON.parse(await readFile("home-cars.json", "utf8"));
    return Array.isArray(data.cars) ? data.cars : [];
  } catch {
    return [];
  }
}

async function pushHome() {
  await exec("git", ["add", "home-cars.json"]);
  const { stdout } = await exec("git", ["status", "--porcelain", "home-cars.json"]);
  if (!stdout.trim()) return false;
  await exec("git", ["commit", "-m", "Add cars found from this Mac"]);
  await exec("git", ["pull", "--rebase", "origin", "main"]);
  await exec("git", ["push", "origin", "main"]);
  return true;
}

async function round() {
  const found = [];
  for (const [source, url] of pages) {
    try {
      const res = await fetch(url, {
        headers: { "user-agent": UA, accept: "text/html", "accept-language": "en-IN,en;q=0.9" },
      });
      const html = await res.text();
      const cars = res.ok ? fromText(source, html, url) : [];
      found.push(...cars);
      console.log(new Date().toLocaleTimeString(), source, res.status, "kept", cars.length);
    } catch (err) {
      console.log(source, "failed", err.message);
    }
  }
  const cars = await readHome();
  const have = new Set(cars.map((car) => `${car.brand}|${car.year}|${car.km}|${car.priceLakh}|${car.title}`));
  let added = 0;
  for (const car of found) {
    const key = `${car.brand}|${car.year}|${car.km}|${car.priceLakh}|${car.title}`;
    if (have.has(key)) continue;
    have.add(key);
    cars.push(car);
    added += 1;
  }
  await writeFile("home-cars.json", JSON.stringify({ cars }, null, 2));
  try {
    const pushed = await pushHome();
    console.log(pushed ? `Pushed ${added} new. ${cars.length} from this Mac.` : `No new cars. ${cars.length} from this Mac.`);
  } catch (err) {
    console.log("Could not push. Sign in with: gh auth login");
    console.log(err instanceof Error ? err.message : err);
  }
}

for (;;) {
  await round();
  await new Promise((resolve) => setTimeout(resolve, 120000));
}
