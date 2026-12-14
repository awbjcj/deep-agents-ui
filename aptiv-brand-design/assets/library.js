const get = (id) => document.getElementById(id);
const pageSize = 24;
const query = new URLSearchParams(location.search);
const catalog = globalThis.aptivCatalog;
let page = 1;
const encode = (path) => path.split("/").map(encodeURIComponent).join("/");
const originalUrl = (file) =>
  file.local ? encode(file.copy) : catalog.root + encode(file.path);
const sources = catalog?.files.map(({ aliases, ...file }) =>
  [file, ...(aliases ?? [])].map((source) => ({
    ...source,
    bytes: file.bytes,
    group: source.path.includes("/") ? source.path.split("/")[0] : "Brands",
    type: source.path.split(".").pop().toLowerCase(),
  }))
);

function asset({ file, others }) {
  const item = get("result").content.firstElementChild.cloneNode(true);
  const original = originalUrl(file);
  const href = file.copy ? encode(file.copy) : original;
  const name = file.path.split("/").pop();
  const picture = item.querySelector(".art");
  const preview =
    /^(svg|png|jpg|jpeg)$/.test(file.type) &&
    (file.bytes <= 2_000_000 || get("photos").checked);
  if (preview) {
    const image = new Image();
    image.alt = "";
    image.loading = "lazy";
    image.onerror = () => {
      picture.textContent = file.type.toUpperCase();
    };
    image.src = href;
    if (file.group === "Logo Pack") {
      picture.classList.add("logo");
      if (name.includes("_rev")) picture.dataset.aptiv = "dark";
    } else if (file.group === "Aptiv Icons") picture.classList.add("icon");
    picture.append(image);
  } else picture.textContent = file.type.toUpperCase();

  item.querySelector("strong").textContent = name;
  item.querySelector(".path").textContent =
    file.path.slice(0, -name.length).replace(/\/$/, "") || "Brands";
  item.querySelector(".size").textContent =
    file.bytes > 1_000_000
      ? (file.bytes / 1_000_000).toFixed(1) + " MB"
      : Math.ceil(file.bytes / 1000) + " KB";
  const open = item.querySelector(".file");
  const source = item.querySelector(".origin");
  open.href = href;
  open.title = file.copy || file.path;
  source.href = original;
  const label = file.local ? "Local source" : "Source";
  source.textContent = label + " ↗";
  source.setAttribute("aria-label", label + " for " + name);
  source.title = file.path;
  if (others.length) {
    const locations = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Other locations (" + others.length + ")";
    locations.append(summary);
    for (const other of others) {
      const link = document.createElement("a");
      link.className = "ap-link";
      link.href = originalUrl(other);
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = other.path;
      locations.append(link);
    }
    item.append(locations);
  }
  return item;
}

function draw(reset = true) {
  if (reset) page = 1;
  const words = get("q").value.toLowerCase().trim().split(/\s+/);
  const files = [];
  for (const paths of sources) {
    const file = paths.find(
      (f) =>
        (!get("group").value || f.group === get("group").value) &&
        (!get("type").value || f.type === get("type").value) &&
        words.every((w) => f.path.toLowerCase().includes(w))
    );
    if (file) files.push({ file, others: paths.filter((p) => p !== file) });
  }
  const start = (page - 1) * pageSize;
  const end = Math.min(files.length, start + pageSize);
  get("results").replaceChildren(...files.slice(start, end).map(asset));
  get("prev").disabled = page === 1;
  get("next").disabled = end === files.length;
  get("page").textContent = files.length
    ? page + " / " + Math.ceil(files.length / pageSize)
    : "";
  get("count").textContent = files.length
    ? `Showing ${start + 1}–${end} of ${files.length} files`
    : "No matches. Clear a filter or try another term.";
}

if (!catalog) {
  get("missing").hidden = false;
  get("description").hidden = true;
} else {
  const rank = (f) =>
    f.copy?.startsWith("assets/logos")
      ? f.type === "svg"
        ? 0
        : 1
      : f.group === "Guidelines folder"
        ? 2
        : f.type === "pptx"
          ? 3
          : 4;
  sources.sort(([a], [b]) => rank(a) - rank(b));
  for (const field of ["group", "type"]) {
    const options = new Set(sources.flat().map((file) => file[field]));
    for (const value of [...options].sort()) {
      get(field).add(
        new Option(field === "type" ? value.toUpperCase() : value, value)
      );
    }
    if (options.has(query.get(field))) get(field).value = query.get(field);
  }
  get("q").value = query.get("q") || "";
  get("browser").hidden = false;
  const form = document.querySelector("form");
  form.addEventListener("submit", (event) => event.preventDefault());
  form.addEventListener("input", () => draw());
  form.addEventListener("reset", () => setTimeout(() => draw(), 0));
  get("photos").addEventListener("change", () => draw(false));
  for (const key of ["prev", "next"])
    get(key).onclick = () => {
      page += key === "next" ? 1 : -1;
      draw(false);
      get("results").querySelector("a")?.focus({ preventScroll: true });
      get("count").scrollIntoView({ block: "start" });
    };
  draw();
}
