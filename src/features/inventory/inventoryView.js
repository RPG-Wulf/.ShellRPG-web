const slotLabels = {
  weapon: "Waffe", armor: "Rüstung", offhand: "Nebenhand", ammo: "Munition",
  ring_left_1: "Ring links 1", ring_left_2: "Ring links 2", ring_left_3: "Ring links 3",
  ring_right_1: "Ring rechts 1", ring_right_2: "Ring rechts 2", ring_right_3: "Ring rechts 3",
};

const categoryLabels = {
  weapon: "Waffen", armor: "Rüstungen", clothing: "Kleidung", accessory: "Schmuck",
  ammo: "Munition", resource: "Materialien", consumable: "Verbrauchsgüter",
  book: "Bücher", scroll: "Schriftrollen", tool: "Werkzeuge", bait: "Köder",
  gem: "Edelsteine", soulstone: "Seelensteine", currency: "Währung",
};

const symbols = {
  weapon: "⚔", armor: "◇", clothing: "✦", offhand: "⬡", ammo: "➶", accessory: "✧",
  resource: "◈", consumable: "✚", book: "▣", scroll: "▤",
};

const panelStates = new WeakMap();

function node(tag, text = "", className = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = className;
  return element;
}

function button(text, onClick, className = "") {
  const element = node("button", text, className);
  element.type = "button";
  element.addEventListener("click", onClick);
  return element;
}

function label(text, field) {
  const element = node("label", text);
  element.append(field);
  return element;
}

function itemIcon(item, fallbackKind, normalizeAssetPath) {
  const kind = item?.category || fallbackKind;
  const glyph = node("span", symbols[kind] || "◈", "ledger-icon");
  glyph.setAttribute("aria-hidden", "true");
  const src = normalizeAssetPath(item?.sprite);
  if (!src) return glyph;
  const image = node("img", "", "ledger-icon");
  image.alt = "";
  image.addEventListener("error", () => image.replaceWith(glyph), { once: true });
  image.src = src;
  return image;
}

function createPanel(mountNode) {
  const title = node("h2", "Inventar");
  const summary = node("p", "", "small");
  const dialog = node("dialog", "", "character-ledger");
  dialog.setAttribute("aria-labelledby", "inventory-dialog-title");
  const heading = node("h2", "Inventar");
  heading.id = "inventory-dialog-title";
  const playerName = node("p", "", "ledger-player");
  const gold = node("span", "", "ledger-currency");
  const close = button("Schließen", () => dialog.close());
  const header = node("header", "", "ledger-header");
  const identity = node("div");
  identity.append(heading, playerName);
  header.append(identity, gold, close);

  const loadout = node("section", "", "ledger-section");
  const slots = node("ul", "", "ledger-slots");
  loadout.append(node("h3", "Angelegt"), slots);

  const pack = node("section", "", "ledger-section");
  const search = node("input");
  search.type = "search";
  search.placeholder = "Name, Werkstoff oder Qualität";
  const category = node("select");
  const filters = node("div", "", "ledger-filters");
  filters.append(label("Suche", search), label("Kategorie", category));
  const tiles = node("ul", "", "ledger-tiles");
  const empty = node("p", "", "ledger-muted");
  empty.setAttribute("role", "status");
  pack.append(node("h3", "Reisegepäck"), filters, tiles, empty);

  const detail = node("section", "", "ledger-section ledger-detail");
  detail.setAttribute("aria-label", "Gegenstandsdetails");
  const report = node("p", "", "ledger-muted");
  report.setAttribute("role", "status");
  const layout = node("div", "", "ledger-layout");
  layout.append(loadout, pack, detail);
  dialog.append(header, layout, report);
  const state = { summary, dialog, playerName, gold, slots, search, category, tiles, empty, detail, report, selectedId: "", signature: "" };
  const open = button("Inventar öffnen", () => {
    dialog.showModal();
    draw(state, true);
    search.focus();
  });
  search.addEventListener("input", () => draw(state, true));
  category.addEventListener("change", () => draw(state, true));
  mountNode.replaceChildren(title, summary, open, dialog);
  return state;
}

function inventoryTile(state, item, subline, fallbackKind, list, ordinal) {
  const tile = button("", () => {
    state.selectedId = item.item_id;
    state.report.textContent = "";
    draw(state, true);
    list.children[ordinal]?.firstElementChild?.focus();
  }, "ledger-tile");
  tile.dataset.quality = item?.quality || "";
  tile.disabled = !item;
  if (item) tile.setAttribute("aria-pressed", String(item.item_id === state.selectedId));
  const copy = node("span", "", "ledger-item-copy");
  copy.append(node("small", subline), node("strong", item?.item_name ?? "Leer"));
  tile.append(itemIcon(item, fallbackKind, state.snapshot.normalizeAssetPath), copy);
  if (item?.quantity > 1) tile.append(node("span", "×" + item.quantity, "ledger-stack"));
  const entry = node("li");
  entry.append(tile);
  return entry;
}

function itemDescription(state, item) {
  const { inventory, equipment, canEquip, onEquip } = state.snapshot;
  const detail = state.detail;
  detail.replaceChildren();
  if (!item) {
    detail.textContent = "Wähle einen Gegenstand aus.";
    return;
  }
  detail.append(node("h3", item.item_name));
  detail.append(node("p", [item.material, item.quality].filter(Boolean).join(" · ")));
  if (item.description && item.description !== item.item_name) detail.append(node("p", item.description));
  const equipped = equipment.find((entry) => entry.occupied !== false && (
    entry.item_id ? entry.item_id === item.item_id : entry.item_name === item.item_name
  ));
  const comparison = equipment.find((entry) => entry.occupied !== false && entry.slot === item.slot);
  const equippedItem = inventory.find((entry) => comparison && (
    comparison.item_id ? comparison.item_id === entry.item_id : comparison.item_name === entry.item_name
  ));
  for (const [field, title] of [["damage", "Schaden"], ["armor", "Schutz"]]) {
    if (!item[field]) continue;
    const delta = item[field] - (equippedItem?.[field] ?? item[field]);
    detail.append(node("p", title + " " + item[field] + (delta ? " (" + (delta > 0 ? "+" : "") + delta + ")" : "")));
  }
  if (Array.isArray(item.affixes) && item.affixes.length) detail.append(node("p", item.affixes.join(" · ")));
  if (!item.slot || !inventory.some((entry) => entry.item_id === item.item_id)) return;
  if (!canEquip && !equipped) detail.append(node("p", "Im Beobachtermodus sind Änderungen gesperrt."));
  const equip = button(equipped ? "Angelegt" : "Anlegen", async () => {
    state.pending = true;
    equip.disabled = true;
    try {
      const message = await onEquip(item.item_id);
      state.report.textContent = message || "";
    } finally {
      state.pending = false;
      draw(state, true);
      state.detail.querySelector("button")?.focus();
    }
  });
  equip.disabled = !!equipped || !canEquip || state.pending;
  detail.append(equip);
}

function draw(state, force = false) {
  if (!state.dialog.open) return;
  const { inventory, equipment, status, canEquip } = state.snapshot;
  const signature = JSON.stringify([inventory, equipment, status.character_name, status.gold, status.silver, canEquip]);
  if (!force && signature === state.signature) return;
  state.signature = signature;
  state.playerName.textContent = status.character_name ?? "";
  state.gold.textContent = (status.gold ?? 0) + " G  ·  " + (status.silver ?? 0) + " S";

  const knownCategories = [...new Set(inventory.map((item) => item.category).filter(Boolean))].sort();
  if (JSON.stringify(knownCategories) !== state.categorySignature) {
    const previous = state.category.value;
    state.category.replaceChildren(new Option("Alle Gegenstände", ""), ...knownCategories.map((value) =>
      new Option(categoryLabels[value] ?? value, value)
    ));
    state.category.value = knownCategories.includes(previous) ? previous : "";
    state.categorySignature = JSON.stringify(knownCategories);
  }
  const visible = inventory.filter((item) =>
    (!state.category.value || state.category.value === item.category) &&
    [item.item_name, item.material, item.quality].filter(Boolean).join(" ").toLocaleLowerCase("de")
      .includes(state.search.value.trim().toLocaleLowerCase("de"))
  ).sort((a, b) => a.item_name.localeCompare(b.item_name, "de"));
  const equipped = Object.keys(slotLabels).map((slot) => {
    const entry = equipment.find((item) => item.slot === slot && item.occupied !== false);
    if (!entry) return null;
    const carried = inventory.find((item) => (
      entry.item_id ? entry.item_id === item.item_id : entry.item_name === item.item_name
    ));
    return { ...carried, ...entry, item_id: entry.item_id || carried?.item_id || slot };
  });
  state.slots.replaceChildren(...Object.entries(slotLabels).map(([slot, description], i) =>
    inventoryTile(state, equipped[i], description, slot, state.slots, i)
  ));
  state.tiles.replaceChildren(...visible.map((item, i) =>
    inventoryTile(state, item, item.material || categoryLabels[item.category] || item.category, item.category, state.tiles, i)
  ));
  state.empty.textContent = visible.length ? "" : "Keine passenden Gegenstände.";
  const selected = inventory.find((item) => item.item_id === state.selectedId)
    ?? equipped.find((item) => item?.item_id === state.selectedId);
  itemDescription(state, selected);
}

export function renderInventoryPanel(mountNode, inventory = [], equipment = [], options = {}) {
  if (!mountNode) return;
  const state = panelStates.get(mountNode) || createPanel(mountNode);
  panelStates.set(mountNode, state);
  const status = options.status ?? {};
  const character = status.character_id || status.character_name;
  if (state.character !== character) {
    state.character = character;
    state.selectedId = "";
    state.report.textContent = "";
  }
  state.snapshot = {
    inventory, equipment, status, canEquip: options.canEquip,
    normalizeAssetPath: options.normalizeAssetPath ?? (() => ""),
    onEquip: options.onEquip,
  };
  state.summary.textContent = inventory.length + (inventory.length === 1 ? " Gegenstandsart" : " Gegenstandsarten");
  draw(state);
}
