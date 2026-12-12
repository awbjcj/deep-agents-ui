// Index the user's archive without changing it. Node 20+, no packages.
import { createHash } from "node:crypto";
import { constants, createReadStream, existsSync } from "node:fs";
import {
  access,
  copyFile,
  mkdir,
  readFile,
  readdir,
  writeFile,
} from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const kit = fileURLToPath(new URL("../", import.meta.url));
const catalog = join(kit, "local/catalog.js");
const prefix = "globalThis.aptivCatalog = ";
const [command, ...args] = process.argv.slice(2);
const portable = new Map();
for (const variant of ["color", "rev_orange", "blk", "rev"]) {
  for (const type of ["svg", "png"]) {
    const name = `aptiv_logo_${variant}_rgb.${type}`;
    portable.set(
      `Logo Pack/On-screen_RGB/${type}/${name}`,
      "assets/logos/" + name
    );
  }
}
for (const [name, source] of Object.entries({
  charging: "08_Automotive/AUTOMOTIVE EV Charging 1",
  vehicle: "08_Automotive/AUTOMOTIVE Vehicle Data",
  driving: "08_Automotive/AUTOMOTIVE Autonomous Driving",
  engineer: "01_Generic/GENERIC Employee Engineer",
  network: "01_Generic/GENERIC Network",
  world: "01_Generic/GENERIC Global Footprint",
})) {
  portable.set(`Aptiv Icons/${source}.svg`, `assets/icons/${name}.svg`);
}
portable.set(
  "Aptiv Images/Vehicles/Aptiv AV Shanghai Wheels.jpg",
  "assets/photos/shanghai.jpg"
);

async function* walk(root, dir = "") {
  const items = await readdir(join(root, dir), { withFileTypes: true });
  items.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of items) {
    const path = dir ? dir + "/" + entry.name : entry.name;
    if (entry.isDirectory()) yield* walk(root, path);
    else if (entry.isFile()) yield path;
  }
}

async function digest(file) {
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const data of createReadStream(file)) {
    bytes += data.length;
    hash.update(data);
  }
  return { bytes, sha256: hash.digest("hex") };
}

// User-supplied icon files can be newer than the matching archive paths.
// Keep both versions when bytes differ, and never overwrite a local icon.
async function inventory(root) {
  const local = new Map();
  const folder = join(kit, "local/files/Aptiv Icons");
  if (existsSync(folder)) {
    for await (const name of walk(folder)) {
      if (!/\.(svg|pptx)$/i.test(name)) continue;
      const path = "Aptiv Icons/" + name;
      const copy = "local/files/" + path;
      local.set(path, {
        path,
        copy,
        local: true,
        ...(await digest(join(kit, copy))),
      });
    }
  }
  const files = [];
  for await (const path of walk(root)) {
    const info = await digest(join(root, path));
    const icon = local.get(path);
    const same = icon?.sha256 === info.sha256;
    if (same) local.delete(path);
    const managed =
      /^(Guidelines folder|Logo Pack|Photo and Video Production|Templates\/(Powerpoint|Word))\//.test(
        path
      );
    const cacheIcon =
      /^Aptiv Icons\/.*\.(svg|pptx)$/i.test(path) && (!icon || same);
    const copy =
      portable.get(path) ||
      (managed || cacheIcon ? "local/files/" + path : undefined);
    files.push({ path, copy, ...info });
  }
  return files.concat([...local.values()]);
}

function uniqueFiles(files) {
  const byHash = new Map();
  for (const { sha256, bytes, ...source } of files) {
    const file = byHash.get(sha256);
    if (file) (file.aliases ??= []).push(source);
    else byHash.set(sha256, { ...source, bytes, sha256 });
  }
  return [...byHash.values()];
}

async function sync() {
  if (!args[0] && !process.env.APTIV_BRANDS_DIR)
    throw Error("Pass the Brands directory or set APTIV_BRANDS_DIR");
  const root = resolve(args[0] || process.env.APTIV_BRANDS_DIR);
  if (kit.startsWith(root + sep) || (root + sep).startsWith(kit))
    throw Error("Use a separate archive directory");
  for (const path of portable.keys()) await access(join(root, path));
  // A local skill installation can be outside the web app's public directory.
  const fonts = join(kit, "../public/fonts");
  for (const name of ["Formular-Light.woff2", "Formular-Bold.woff2"]) {
    const font = join(fonts, name);
    if (
      await access(font).then(
        () => true,
        () => false
      )
    ) {
      await mkdir(join(kit, "local/fonts"), { recursive: true });
      await copyFile(font, join(kit, "local/fonts", name));
    }
  }
  const files = await inventory(root);
  for (const { path, copy, sha256, local } of files) {
    if (!copy || local) continue;
    const target = join(kit, copy);
    if (existsSync(target) && (await digest(target)).sha256 === sha256)
      continue;
    await mkdir(dirname(target), { recursive: true });
    const flags = copy.startsWith("local/files/Aptiv Icons/")
      ? constants.COPYFILE_EXCL
      : 0;
    await copyFile(join(root, path), target, flags);
    if ((await digest(target)).sha256 !== sha256)
      throw Error("Copy mismatch " + path);
  }
  const data = {
    root: pathToFileURL(root + sep).href,
    files: uniqueFiles(files),
  };
  await writeFile(
    join(kit, "assets/originals.json"),
    JSON.stringify(
      files.filter((f) => !f.local && portable.has(f.path)),
      null,
      2
    ) + "\n"
  );
  await writeFile(catalog, prefix + JSON.stringify(data) + ";\n");
  console.log(
    `Indexed ${data.files.length} unique files from ${files.length} sources, including ${files.filter((f) => f.local).length} local additions.`
  );
}

async function load() {
  const js = (await readFile(catalog, "utf8")).trim();
  if (!js.startsWith(prefix) || !js.endsWith(";"))
    throw Error("Invalid catalog");
  return JSON.parse(js.slice(prefix.length, -1));
}

if (command === "sync") {
  await sync();
} else if (command === "search") {
  const { root, files } = await load();
  const terms = args.join(" ").toLowerCase().split(/\s+/);
  for (const file of files) {
    const sources = [file, ...(file.aliases ?? [])];
    const match = sources.find(({ path }) =>
      terms.every((term) => path.toLowerCase().includes(term))
    );
    if (match) {
      const { path, copy, local } = match;
      console.log(
        path +
          (local ? " [local]" : "") +
          "\n  " +
          (copy ? join(kit, copy) : join(fileURLToPath(root), path))
      );
      for (const other of sources)
        if (other !== match) console.log("  Also in " + other.path);
    }
  }
} else if (command === "verify") {
  const { root, files } = await load();
  const source = fileURLToPath(root);
  const current = await inventory(source);
  if (JSON.stringify(uniqueFiles(current)) !== JSON.stringify(files))
    throw Error(
      "Archive, local icons or catalog changed. Review changes and re-run sync."
    );
  for (const { copy, sha256, local } of current) {
    if (copy && !local && (await digest(join(kit, copy))).sha256 !== sha256)
      throw Error("Digest mismatch " + copy);
  }
  console.log(
    `Verified ${current.length} sources and their working copies across ${files.length} unique files.`
  );
} else {
  throw Error('Use sync "<Brands directory>", search <words>, or verify');
}
