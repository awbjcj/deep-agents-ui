const byId = (id) => document.getElementById(id);

function logos() {
  const mono = byId("mono").checked;
  const options = mono
    ? [
        ["blk", "Black"],
        ["rev", "White"],
      ]
    : [
        ["color", "Full color"],
        ["rev_orange", "Reverse color"],
      ];
  byId("logos").innerHTML = options
    .map(([key, label], index) => {
      const base = "assets/logos/aptiv_logo_" + key + "_rgb";
      return `<figure>
      <div class="logo-stage" data-aptiv="${index ? "dark" : "light"}"><img src="${base}.svg" alt="Aptiv"></div>
      <figcaption class="under"><strong>${label}</strong>
      <span><a href="${base}.svg" download aria-label="${label} SVG">SVG</a>
      <a href="${base}.png" download aria-label="${label} PNG">PNG</a></span></figcaption>
    </figure>`;
    })
    .join("");
}
byId("mono").addEventListener("change", logos);
logos();

let timeout;
async function copyValue(name, value) {
  try {
    await navigator.clipboard.writeText(value);
    byId("notice").textContent = "Copied " + name + " · " + value;
    clearTimeout(timeout);
    timeout = setTimeout(() => (byId("notice").textContent = ""), 3000);
  } catch {
    window.prompt("Copy " + name, value);
  }
}

function swatchValue(key, item, format) {
  switch (format) {
    case "hex":
      return item.value;
    case "css":
      return "var(--aptiv-raw-" + key + ")";
    case "rgb":
      return item.value
        .slice(1)
        .match(/../g)
        .map((v) => parseInt(v, 16))
        .join(", ");
    default: {
      const print = item[format];
      if (!print) return null;
      return (
        (key === "black" ? print[0] : "Pantone " + print[0]) +
        "\nCMYK " +
        print[1]
      );
    }
  }
}
function swatches() {
  byId("primary").replaceChildren();
  byId("secondary").replaceChildren();
  for (const [key, item] of Object.entries(globalThis.aptivPalette)) {
    const value = swatchValue(key, item, byId("format").value);
    const card = document.createElement("button");
    card.className = key;
    card.style.setProperty("--sample", "var(--aptiv-raw-" + key + ")");
    card.title = item.description;
    card.innerHTML = "<i></i><strong></strong><code></code>";
    card.querySelector("strong").textContent = item.name;
    card.querySelector("code").textContent = value || "Unspecified";
    card.disabled = !value;
    card.onclick = () => copyValue(item.name, value);
    byId(item.group === "Secondary" ? "secondary" : "primary").append(card);
  }
}
byId("format").addEventListener("change", swatches);
swatches();

function typeSample() {
  const specimen = byId("specimen");
  specimen.textContent = byId("sample").value;
  specimen.style.fontFamily =
    byId("family").value === "Arial"
      ? "var(--aptiv-family-office)"
      : "var(--aptiv-family)";
  specimen.style.fontWeight =
    byId("weight").value === "bold"
      ? "var(--aptiv-display-weight)"
      : "var(--aptiv-body-weight)";
}
for (const id of ["sample", "family", "weight"])
  byId(id).addEventListener("input", typeSample);
typeSample();
document.querySelector(".grid-demo").innerHTML = "<i></i>".repeat(12);
for (const [key, label] of Object.entries({
  driving: "Autonomous driving",
  charging: "EV charging",
  vehicle: "Vehicle data",
  engineer: "Engineer",
  network: "Network",
  world: "Global footprint",
})) {
  const link = document.createElement("a");
  link.href = "assets/icons/" + key + ".svg";
  link.download = key + ".svg";
  link.innerHTML = `<img src="${link.href}" alt=""><span>${label}</span>`;
  byId("pictograms").append(link);
}

byId("night").addEventListener("change", (event) => {
  byId("demo").dataset.aptiv = event.target.checked ? "dark" : "light";
});
const field = byId("subject");
const dialog = byId("confirm");
const feedback = byId("feedback");
const initial = feedback.innerHTML;
function clearValidation() {
  field.removeAttribute("aria-invalid");
  byId("validation").textContent = "";
}
field.addEventListener("input", clearValidation);
byId("thread").addEventListener("reset", () => {
  clearValidation();
  feedback.innerHTML = initial;
  delete feedback.dataset.status;
});
byId("thread").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!field.value.trim()) {
    field.setAttribute("aria-invalid", "true");
    byId("validation").textContent = "Enter a thread name.";
    field.focus();
    return;
  }
  byId("proposed").textContent = field.value.trim();
  dialog.returnValue = "";
  dialog.showModal();
});
dialog.addEventListener("close", () => {
  if (dialog.returnValue !== "create") return;
  feedback.dataset.status = "success";
  feedback.innerHTML = "<strong>Created in preview.</strong> ";
  feedback.append(field.value.trim());
});

// Resolve against the two actual theme scopes, including inherited aliases.
const light = getComputedStyle(document.documentElement);
const dark = getComputedStyle(document.querySelector("header"));
const tokenRows = [];
for (const [layer, names] of Object.entries(globalThis.aptivGroups)) {
  for (const name of names) {
    const key = "--aptiv-" + name;
    const row = byId("token-rows").insertRow();
    const button = document.createElement("button");
    button.textContent = key;
    button.className = "ap-link";
    button.onclick = () => copyValue(name, "var(" + key + ")");
    row.insertCell().append(button);
    for (const theme of [light, dark])
      row.insertCell().textContent = theme.getPropertyValue(key).trim();
    tokenRows.push({ layer, key, row });
  }
}
function filterTokens() {
  const layer = byId("layer").value;
  const query = byId("token-query")
    .value.trim()
    .toLowerCase()
    .replace(/\s+/g, "-");
  let count = 0;
  for (const token of tokenRows) {
    token.row.hidden =
      Boolean(layer && layer !== token.layer) || !token.key.includes(query);
    if (!token.row.hidden) count++;
  }
  byId("token-count").textContent = count
    ? count + " of " + tokenRows.length + " tokens"
    : "No matches. Try another name or layer.";
  document.querySelector(".token-list").scrollTop = 0;
}
byId("token-query").addEventListener("input", filterTokens);
byId("layer").addEventListener("change", filterTokens);
filterTokens();
