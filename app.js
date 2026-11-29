const DB_NAME = "closetly-wardrobe";
const DB_VERSION = 1;
const STORE = "items";
const CATEGORIES = ["All", "Tops", "Bottoms", "Dresses", "Outerwear", "Shoes", "Accessories"];
const OCCASIONS = ["Everyday", "Work", "Date", "Wedding", "Party", "Active"];
const viewRoot = document.querySelector("#view-root");
const itemDialog = document.querySelector("#item-dialog");
const locationDialog = document.querySelector("#location-dialog");
const objectUrls = new Map();
let items = [];
let currentView = "overview";
let activeCategory = "All";
let activeOccasion = "Everyday";
let currentWeather = null;
let weatherCity = localStorage.getItem("closetly-city") || "";
let tryOnTop = "";
let tryOnBottom = "";

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function storeItem(item) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(item);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

async function removeStoredItem(id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

async function loadItems() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
    request.onsuccess = () => { db.close(); resolve(request.result); };
    request.onerror = () => { db.close(); reject(request.error); };
  });
}

function imageUrl(item) {
  if (!objectUrls.has(item.id)) objectUrls.set(item.id, URL.createObjectURL(item.image));
  return objectUrls.get(item.id);
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function toast(message) {
  document.querySelector(".toast")?.remove();
  const node = document.createElement("div");
  node.className = "toast";
  node.textContent = message;
  document.body.append(node);
  window.setTimeout(() => node.remove(), 3000);
}

function navTo(view) {
  currentView = view;
  document.querySelectorAll(".nav-link").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === view);
  });
  const names = { overview: "Overview", wardrobe: "My wardrobe", outfits: "Outfit ideas", tryon: "Try-on studio" };
  document.querySelector("#page-name").textContent = names[view];
  render();
}

function weatherDescription(code) {
  if ([0, 1].includes(code)) return "Clear skies";
  if ([2, 3].includes(code)) return "Partly cloudy";
  if ([45, 48].includes(code)) return "Foggy";
  if ([51, 53, 55, 61, 63, 65, 80, 81, 82].includes(code)) return "Rain expected";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "Snow expected";
  if ([95, 96, 99].includes(code)) return "Thunderstorms";
  return "Local forecast";
}

function weatherIcon(code) {
  if ([0, 1].includes(code)) return "☀";
  if ([2, 3, 45, 48].includes(code)) return "☁";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "❄";
  if ([95, 96, 99].includes(code)) return "ϟ";
  return "☂";
}

function updateWeatherUI() {
  const label = currentWeather ? `${Math.round(currentWeather.temperature)}° · ${weatherCity}` : "Add your location";
  document.querySelector("#weather-label").textContent = label;
  document.querySelector("#mini-weather").textContent = currentWeather ? `${Math.round(currentWeather.temperature)}° · ${weatherDescription(currentWeather.code)}` : "Set your city";
  document.querySelector("#mini-city").textContent = currentWeather ? weatherCity : "Weather-aware styling";
  document.querySelector(".weather-mini-icon").textContent = currentWeather ? weatherIcon(currentWeather.code) : "☀";
}

async function fetchWeather(city) {
  const geoUrl = new URL("https://geocoding-api.open-meteo.com/v1/search");
  geoUrl.search = new URLSearchParams({ name: city, count: "1", language: "en", format: "json" });
  const geoResponse = await fetch(geoUrl);
  if (!geoResponse.ok) throw new Error("Could not find that city. Check the spelling and try again.");
  const geo = await geoResponse.json();
  if (!geo.results?.length) throw new Error("City not found. Try a nearby larger city.");
  const place = geo.results[0];
  const forecastUrl = new URL("https://api.open-meteo.com/v1/forecast");
  forecastUrl.search = new URLSearchParams({
    latitude: place.latitude, longitude: place.longitude,
    current: "temperature_2m,apparent_temperature,precipitation,weather_code",
    temperature_unit: "celsius", timezone: "auto"
  });
  const forecastResponse = await fetch(forecastUrl);
  if (!forecastResponse.ok) throw new Error("Weather service is unavailable right now.");
  const forecast = await forecastResponse.json();
  weatherCity = `${place.name}${place.country_code ? `, ${place.country_code}` : ""}`;
  currentWeather = {
    temperature: forecast.current.temperature_2m,
    feelsLike: forecast.current.apparent_temperature,
    precipitation: forecast.current.precipitation,
    code: forecast.current.weather_code
  };
  localStorage.setItem("closetly-city", city);
  updateWeatherUI();
  render();
}

function weatherAdvice() {
  if (!currentWeather) return "Add your city for weather-aware outfit suggestions.";
  const { temperature, precipitation, code } = currentWeather;
  if (precipitation > 0 || [51, 53, 55, 61, 63, 65, 80, 81, 82, 95, 96, 99].includes(code)) return "Rain is in the forecast. Add a water-resistant layer and choose shoes that can handle wet streets.";
  if (temperature < 10) return "It’s chilly outside. A warm outer layer will make your outfit more comfortable.";
  if (temperature < 18) return "A light jacket or a medium-weight layer should work well today.";
  if (temperature > 29) return "It’s warm out. Choose breathable, lightweight pieces and comfortable shoes.";
  return "Comfortable weather today. You have room to style a light layer or keep it simple.";
}

function scoreOutfit(occasion) {
  const tops = items.filter((item) => item.category === "Tops");
  const bottoms = items.filter((item) => item.category === "Bottoms");
  const dresses = items.filter((item) => item.category === "Dresses");
  const outerwear = items.filter((item) => item.category === "Outerwear");
  const shoes = items.filter((item) => item.category === "Shoes");
  const allLooks = [];
  const warmthPenalty = (item) => {
    if (!currentWeather) return 0;
    const t = currentWeather.temperature;
    if (t < 15 && item.warmth === "Light") return -12;
    if (t > 27 && item.warmth === "Warm") return -13;
    if (t < 9 && item.warmth === "Warm") return 7;
    if (t > 30 && item.warmth === "Light") return 7;
    return 2;
  };
  const occasionScore = (item) => {
    const formality = { Wedding: 1, Work: 1, Date: 0.6, Party: 0.8, Everyday: 0, Active: -0.5 }[occasion] || 0;
    const match = item.occasion === occasion ? 14 : item.occasion === "Everyday" ? 4 : 0;
    const formalBoost = ["Wedding", "Work", "Date", "Party"].includes(occasion) && ["Dresses", "Outerwear"].includes(item.category) ? 5 : 0;
    return match + formalBoost + formality + warmthPenalty(item);
  };
  for (const dress of dresses) {
    allLooks.push({ pieces: [dress], score: occasionScore(dress) + 10, title: dress.name });
  }
  for (const top of tops) for (const bottom of bottoms) {
    allLooks.push({ pieces: [top, bottom], score: occasionScore(top) + occasionScore(bottom), title: `${top.name} + ${bottom.name}` });
  }
  return allLooks
    .map((look) => {
      const layer = outerwear.sort((a, b) => warmthPenalty(b) - warmthPenalty(a))[0];
      const footwear = shoes[0];
      const pieces = [...look.pieces];
      if (layer && currentWeather && currentWeather.temperature < 17) pieces.push(layer);
      if (footwear) pieces.push(footwear);
      const score = Math.max(70, Math.min(99, Math.round(74 + look.score)));
      return { ...look, pieces, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

function miniLookCard(look, index) {
  const looks = ["art-a", "art-b", "art-c"];
  const label = ["Easy everyday", "Smart & polished", "A little dressed up"][index] || "Your outfit";
  const details = look.pieces.map((piece) => piece.name).join(" · ");
  const image = look.pieces.find((piece) => piece.category === "Tops" || piece.category === "Dresses");
  return `<article class="outfit-card">
    <div class="outfit-art ${looks[index % looks.length]}">
      <span class="occasion-pill">${escapeHtml(activeOccasion)}</span>
      ${image ? `<img src="${imageUrl(image)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.72">` : ""}
      <div class="mini-look"><span class="look-head"></span><span class="look-body"></span><span class="look-top"></span><span class="look-bottom"></span></div>
    </div>
    <div class="outfit-info"><h3>${escapeHtml(label)}</h3><p>${escapeHtml(details)}</p><div class="outfit-meta"><span>${look.pieces.length} pieces</span><b>${look.score}% match</b></div></div>
  </article>`;
}

function renderOverview() {
  const suggestions = scoreOutfit(activeOccasion);
  const weatherLine = currentWeather
    ? `${escapeHtml(weatherDescription(currentWeather.code))} in ${escapeHtml(weatherCity)} · ${Math.round(currentWeather.temperature)}°C`
    : "Set a city to get outfit ideas that fit the forecast";
  viewRoot.innerHTML = `
    <section class="welcome-row">
      <div><h1>Good style starts here.</h1><p>Your closet, the weather, and a little inspiration—all in one place.</p></div>
      <button class="button button-primary" data-action="add-item">＋ Add clothing <span>→</span></button>
    </section>
    <section class="hero-card">
      <div class="hero-copy"><span class="hero-tag"><i></i> YOUR DAILY EDIT</span><h2>Get dressed for the day, your way.</h2><p>${weatherLine}. Curated from pieces you already own.</p><button class="button button-primary" data-action="outfits">Find my outfit <span>→</span></button></div>
      <div class="hero-art" aria-hidden="true"><div class="art-circle"></div><div class="art-figure"><span class="figure-hair"></span><span class="figure-head"></span><span class="figure-neck"></span><span class="figure-arm left"></span><span class="figure-arm right"></span><span class="figure-top"></span><span class="figure-pants"></span></div><div class="floating-note"><span class="spark">✦</span> TODAY'S PICK<strong>${currentWeather ? `${Math.round(currentWeather.temperature)}° ${weatherDescription(currentWeather.code)}` : "Made for you"}</strong></div></div>
    </section>
    <section class="stat-grid">
      <div class="stat-card"><div class="stat-icon green">▦</div><div><span>Pieces in your closet</span><strong>${items.length}</strong></div></div>
      <div class="stat-card"><div class="stat-icon pink">✳</div><div><span>Outfits to explore</span><strong>${suggestions.length}</strong></div></div>
      <div class="stat-card"><div class="stat-icon purple">${currentWeather ? weatherIcon(currentWeather.code) : "☼"}</div><div><span>Outside right now</span><strong>${currentWeather ? `${Math.round(currentWeather.temperature)}°` : "—"}</strong></div></div>
    </section>
    <section class="section-heading"><h2>Made from your wardrobe</h2><button class="text-link" data-action="outfits">See all ideas →</button></section>
    <section class="outfit-grid">${suggestions.length ? suggestions.map(miniLookCard).join("") : `<div class="empty-state"><strong>Your first outfit is waiting</strong>Add a few tops and bottoms to see outfit ideas here.<br><br><button class="button button-outline" data-action="add-item">Add your first item</button></div>`}</section>`;
}

function renderWardrobe() {
  const query = document.querySelector("#wardrobe-search")?.value.toLowerCase() || "";
  const visible = items.filter((item) => (activeCategory === "All" || item.category === activeCategory)
    && `${item.name} ${item.category} ${item.color || ""}`.toLowerCase().includes(query));
  viewRoot.innerHTML = `
    <section class="page-intro"><h1>My wardrobe</h1><p>A little archive of the pieces you love wearing.</p></section>
    <div class="toolbar"><label class="search-box"><input id="wardrobe-search" type="search" placeholder="Search your clothes..." value="${escapeHtml(query)}"></label><div class="filter-row"><button class="button button-outline" id="export-dataset">Export labels</button><button class="button button-primary" data-action="add-item">＋ Add item</button></div></div>
    <div class="toolbar filters">${CATEGORIES.map((category) => `<button class="filter-chip ${activeCategory === category ? "selected" : ""}" data-category="${category}">${category === "All" ? `All (${items.length})` : `${category} (${items.filter((item) => item.category === category).length})`}</button>`).join("")}</div>
    <section class="wardrobe-grid">${visible.length ? visible.map((item) => `<article class="item-card">
      <div class="item-photo"><img src="${imageUrl(item)}" alt="${escapeHtml(item.name)}" loading="lazy"><button class="item-remove" data-remove="${item.id}" aria-label="Remove ${escapeHtml(item.name)}">×</button></div>
      <div class="item-details"><h3>${escapeHtml(item.name)}</h3><div class="item-sub"><span>${escapeHtml(item.color || item.occasion || "Wardrobe staple")}</span><span class="item-category">${escapeHtml(item.category)}</span></div></div>
    </article>`).join("") : `<div class="empty-state"><strong>${items.length ? "No pieces in this view" : "Your wardrobe is ready for its first piece"}</strong>${items.length ? "Try another category or search term." : "Add a clothing photo to start building outfit ideas."}<br><br><button class="button button-outline" data-action="add-item">Add an item</button></div>`}</section>`;
  document.querySelector("#wardrobe-search").addEventListener("input", (event) => {
    const position = event.target.selectionStart;
    renderWardrobe();
    const search = document.querySelector("#wardrobe-search");
    search.focus();
    search.setSelectionRange(position, position);
  });
  document.querySelector("#export-dataset").addEventListener("click", exportDataset);
  document.querySelectorAll("[data-category]").forEach((button) => button.addEventListener("click", () => {
    activeCategory = button.dataset.category;
    renderWardrobe();
  }));
  document.querySelectorAll("[data-remove]").forEach((button) => button.addEventListener("click", async () => {
    const item = items.find((entry) => entry.id === button.dataset.remove);
    if (!item || !window.confirm(`Remove "${item.name}" from your wardrobe?`)) return;
    await removeStoredItem(item.id);
    if (objectUrls.has(item.id)) URL.revokeObjectURL(objectUrls.get(item.id));
    objectUrls.delete(item.id);
    items = items.filter((entry) => entry.id !== item.id);
    document.querySelector("#nav-count").textContent = items.length;
    renderWardrobe();
    toast("Item removed from your wardrobe.");
  }));
}

async function exportDataset() {
  if (!items.length) {
    toast("Add clothing photos before exporting the dataset.");
    return;
  }
  const toDataUrl = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  try {
    const records = await Promise.all(items.map(async (item) => ({
      image: { name: `${item.id}.${item.image.type.split("/")[1] || "img"}`, mimeType: item.image.type, dataUrl: await toDataUrl(item.image) },
      labels: { category: item.category, color: item.color, occasion: item.occasion, warmth: item.warmth },
      metadata: { name: item.name, addedAt: new Date(item.addedAt).toISOString() }
    })));
    const file = new Blob([JSON.stringify({ schemaVersion: 1, exportedAt: new Date().toISOString(), records }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = "closetly-labeled-images.json";
    link.click();
    URL.revokeObjectURL(url);
    toast(`Exported ${records.length} labeled image${records.length === 1 ? "" : "s"}.`);
  } catch (error) {
    console.error("Could not export dataset:", error);
    toast("Could not export the dataset. Please try again.");
  }
}

function renderOutfits() {
  const suggestions = scoreOutfit(activeOccasion);
  const advice = weatherAdvice();
  viewRoot.innerHTML = `
    <section class="page-intro"><h1>Outfit ideas</h1><p>Thoughtful combinations, made with the clothes you already own.</p></section>
    <section class="weather-banner"><span class="weather-banner-icon">${currentWeather ? weatherIcon(currentWeather.code) : "☼"}</span><div><strong>${currentWeather ? `${escapeHtml(weatherDescription(currentWeather.code))} in ${escapeHtml(weatherCity)}` : "Weather-aware styling"}</strong><p>${escapeHtml(advice)}</p></div>${currentWeather ? `<div class="weather-details"><b>${Math.round(currentWeather.temperature)}°C</b>feels like ${Math.round(currentWeather.feelsLike)}°</div>` : `<button class="button button-outline" data-action="location">Set location</button>`}</section>
    <section class="recommendation-layout">
      <aside class="preference-panel"><h2>What's the occasion?</h2><div class="occasion-list">${OCCASIONS.map((occasion) => `<button class="occasion-option ${activeOccasion === occasion ? "selected" : ""}" data-occasion="${occasion}">${occasion}</button>`).join("")}</div><div class="tryon-note">Suggestions adapt to your selected occasion and, when available, local temperature and rain.</div></aside>
      <div class="recommendation-results"><div class="section-heading"><h2>Your best matches</h2><span class="match-score">${suggestions.length ? `${suggestions.length} looks` : ""}</span></div>
        ${suggestions.length ? `<div class="suggestion-list">${suggestions.map((look, index) => `<div class="suggestion-row"><div class="suggestion-swatch">${index === 0 ? "✦" : "◈"}</div><div><strong>${escapeHtml(look.title)}</strong><span>${escapeHtml(look.pieces.map((piece) => piece.category).join(" · "))}</span></div><span class="match-score">${look.score}% match</span></div>`).join("")}</div><section class="outfit-grid" style="margin-top:16px">${suggestions.map(miniLookCard).join("")}</section>` : `<div class="empty-state"><strong>Add clothes to get styled</strong>To suggest a complete outfit, add at least one top and one bottom—or a dress.<br><br><button class="button button-outline" data-action="add-item">Add clothing</button></div>`}
      </div>
    </section>`;
  document.querySelectorAll("[data-occasion]").forEach((button) => button.addEventListener("click", () => {
    activeOccasion = button.dataset.occasion;
    renderOutfits();
  }));
}

function optionsFor(category, selected) {
  const matches = items.filter((item) => item.category === category);
  return `<option value="">Choose ${category.toLowerCase()}</option>${matches.map((item) => `<option value="${item.id}" ${selected === item.id ? "selected" : ""}>${escapeHtml(item.name)}</option>`).join("")}`;
}

function svgGarment(item, kind, color) {
  if (item) return `<image href="${imageUrl(item)}" x="${kind === "top" ? 67 : 84}" y="${kind === "top" ? 121 : 225}" width="${kind === "top" ? 126 : 92}" height="${kind === "top" ? 120 : 125}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${kind}Clip)"/>`;
  if (kind === "top") return `<path d="M92 124 L108 112 L126 120 L134 139 L125 147 L120 136 L120 226 L87 226 L87 136 L82 147 L73 140 L83 120 Z" fill="${color}"/>`;
  return `<path d="M88 225 L120 225 L119 337 L108 337 L101 270 L96 337 L84 337 Z" fill="${color}"/>`;
}

function renderTryOn() {
  const top = items.find((item) => item.id === tryOnTop);
  const bottom = items.find((item) => item.id === tryOnBottom);
  viewRoot.innerHTML = `
    <section class="page-intro"><h1>Try-on studio</h1><p>Preview a look on your digital mannequin before you put it together.</p></section>
    <section class="tryon-layout">
      <div class="tryon-stage"><span class="stage-label">2D OUTFIT PREVIEW</span>
        <svg class="avatar-svg" viewBox="0 0 260 390" role="img" aria-label="Mannequin wearing selected wardrobe items">
          <defs><clipPath id="topClip"><path d="M92 124 L108 112 L126 120 L134 139 L125 147 L120 136 L120 226 L87 226 L87 136 L82 147 L73 140 L83 120 Z"/></clipPath><clipPath id="bottomClip"><path d="M88 225 L120 225 L119 337 L108 337 L101 270 L96 337 L84 337 Z"/></clipPath></defs>
          <ellipse cx="104" cy="369" rx="63" ry="9" fill="#d2d9c9"/>
          <path d="M89 337 L108 337 L105 362 L82 365 Q79 359 86 354 Z" fill="#f3f0e9"/><path d="M109 337 L120 337 L128 354 Q136 359 130 365 L104 363 Z" fill="#f3f0e9"/>
          <path d="M79 139 Q66 159 58 207 Q56 216 63 219 Q70 220 73 210 L91 157 Z" fill="#bc896e"/><path d="M126 139 Q139 159 146 207 Q148 216 141 219 Q134 220 131 210 L114 157 Z" fill="#bc896e"/>
          <path d="M95 91 L113 91 L116 119 L91 119 Z" fill="#bc896e"/>
          <ellipse cx="104" cy="68" rx="28" ry="34" fill="#c99578"/>
          <path d="M76 67 Q72 24 105 27 Q137 27 133 74 L126 61 Q119 54 116 44 Q104 58 82 57 L81 77 Z" fill="#43372f"/>
          ${svgGarment(top, "top", "#9aa889")}
          ${svgGarment(bottom, "bottom", "#52574b")}
          <circle cx="94" cy="68" r="1.5" fill="#4a372e"/><circle cx="114" cy="68" r="1.5" fill="#4a372e"/>
          <path d="M98 81 Q104 85 110 81" fill="none" stroke="#965f50" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
      </div>
      <aside class="tryon-controls"><h2>Style your look</h2><p>Choose pieces from your wardrobe to see a quick outfit preview.</p>
        <label class="field">Top or dress<select id="tryon-top">${optionsFor("Tops", tryOnTop)}${optionsFor("Dresses", tryOnTop).replace('<option value="">Choose dresses</option>', '<option value="">Or choose a dress</option>')}</select></label>
        <label class="field">Bottoms<select id="tryon-bottom">${optionsFor("Bottoms", tryOnBottom)}</select></label>
        <div class="tryon-note"><strong>Preview, not a fit guarantee.</strong><br>This 2D mannequin shows your item photos as a visual outfit mock-up. It does not simulate garment fit or generate a photorealistic try-on.</div>
        ${items.length < 1 ? `<button class="button button-primary" data-action="add-item" style="width:100%;margin-top:14px">Add your first clothing item</button>` : ""}
      </aside>
    </section>`;
  document.querySelector("#tryon-top").addEventListener("change", (event) => { tryOnTop = event.target.value; renderTryOn(); });
  document.querySelector("#tryon-bottom").addEventListener("change", (event) => { tryOnBottom = event.target.value; renderTryOn(); });
}

function render() {
  document.querySelector("#nav-count").textContent = items.length;
  if (currentView === "wardrobe") return renderWardrobe();
  if (currentView === "outfits") return renderOutfits();
  if (currentView === "tryon") return renderTryOn();
  renderOverview();
}

function suggestFromFilename(filename) {
  const name = filename.toLowerCase();
  if (/dress|gown|frock|saree|kurta|shirt dress/.test(name)) return "Dresses";
  if (/pant|trouser|jean|jeans|skirt|short|legging/.test(name)) return "Bottoms";
  if (/coat|jacket|blazer|hoodie|sweater|cardigan/.test(name)) return "Outerwear";
  if (/shoe|sneaker|boot|heel|sandal|loafer/.test(name)) return "Shoes";
  if (/bag|belt|hat|scarf|watch|jewel|accessor/.test(name)) return "Accessories";
  return "Tops";
}

document.querySelectorAll(".nav-link").forEach((button) => button.addEventListener("click", () => navTo(button.dataset.view)));
document.body.addEventListener("click", (event) => {
  const action = event.target.closest("[data-action]")?.dataset.action;
  if (action === "add-item") itemDialog.showModal();
  if (action === "outfits") navTo("outfits");
  if (action === "location") locationDialog.showModal();
});
document.querySelector("#weather-button").addEventListener("click", () => locationDialog.showModal());
document.querySelector("#weather-shortcut").addEventListener("click", () => locationDialog.showModal());
document.querySelectorAll("[data-close-dialog]").forEach((button) => button.addEventListener("click", () => button.closest("dialog").close()));

const imageInput = document.querySelector("#item-image");
imageInput.addEventListener("change", () => {
  const file = imageInput.files[0];
  if (!file) return;
  document.querySelector("#item-form [name=name]").value = file.name.replace(/\.[^.]+$/, "").replace(/[-_]/g, " ");
  document.querySelector("#item-form [name=category]").value = suggestFromFilename(file.name);
  const preview = document.querySelector("#image-preview");
  preview.src = URL.createObjectURL(file);
  preview.hidden = false;
  document.querySelector("#upload-title").textContent = file.name;
});

document.querySelector("#item-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const file = imageInput.files[0];
  if (!file || !file.type.startsWith("image/")) {
    toast("Please select a valid image.");
    return;
  }
  const data = new FormData(form);
  const item = {
    id: crypto.randomUUID(),
    name: String(data.get("name") || file.name.replace(/\.[^.]+$/, "")),
    category: String(data.get("category")),
    color: String(data.get("color") || ""),
    occasion: String(data.get("occasion")),
    warmth: String(data.get("warmth")),
    image: file,
    addedAt: Date.now()
  };
  try {
    await storeItem(item);
    items.unshift(item);
    itemDialog.close();
    form.reset();
    document.querySelector("#image-preview").hidden = true;
    document.querySelector("#upload-title").textContent = "Drop a photo here or browse";
    document.querySelector("#nav-count").textContent = items.length;
    render();
    toast("Added to your wardrobe.");
  } catch (error) {
    console.error("Could not save wardrobe item:", error);
    toast("Could not save this item. Your browser storage may be full.");
  }
});

document.querySelector("#location-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const city = String(new FormData(form).get("city")).trim();
  const submitButton = form.querySelector('button[type="submit"]');
  const originalLabel = submitButton.innerHTML;
  submitButton.disabled = true;
  submitButton.textContent = "Checking forecast...";
  try {
    await fetchWeather(city);
    locationDialog.close();
    form.reset();
    toast(`Weather updated for ${weatherCity}.`);
  } catch (error) {
    toast(error.message || "Could not load weather. Try again.");
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = originalLabel;
  }
});

async function start() {
  try {
    items = await loadItems();
  } catch (error) {
    console.error("Could not load wardrobe:", error);
    toast("Browser storage is unavailable. Try a current version of Chrome, Firefox or Edge.");
  }
  updateWeatherUI();
  render();
  if (weatherCity) {
    fetchWeather(weatherCity).catch((error) => {
      console.warn("Could not refresh the saved weather location:", error);
      toast("Saved weather location could not be refreshed. Check your connection.");
    });
  }
}

start();
