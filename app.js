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
let personPhotoUrl = "";
let tryOnScale = 48;
let tryOnHorizontal = 50;
let tryOnVertical = 30;
let garmentClassifier = null;
let installPromptEvent = null;
let classifierScripts = null;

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
  const personStage = personPhotoUrl
    ? `<canvas id="tryon-canvas" class="tryon-canvas" width="768" height="1024" aria-label="Your photo with selected clothes overlaid"></canvas>`
    : `<div class="person-empty"><span class="person-empty-icon">♙</span><strong>Add a full-body photo to get started</strong><span>Use a clear, front-facing photo in good light. It stays on this device.</span><button class="button button-outline" data-action="person-photo">Choose your photo</button></div>`;
  viewRoot.innerHTML = `
    <section class="page-intro"><h1>Try it on</h1><p>Preview your wardrobe on your own photo. Your photo is never uploaded or saved.</p></section>
    <section class="tryon-layout">
      <div class="tryon-stage personal-stage"><span class="stage-label">YOUR PHOTO PREVIEW</span>
        ${personStage}
        ${personPhotoUrl ? `<div class="stage-actions"><button class="stage-action" data-action="person-photo">Change photo</button><button class="stage-action" data-action="clear-person">Remove photo</button></div>` : ""}
      </div>
      <aside class="tryon-controls"><h2>Make the look yours</h2><p>Choose clothing from your wardrobe. Adjust the placement over your photo.</p>
        <label class="field">Top or dress<select id="tryon-top">${optionsFor("Tops", tryOnTop)}${optionsFor("Dresses", tryOnTop).replace('<option value="">Choose dresses</option>', '<option value="">Or choose a dress</option>')}</select></label>
        <label class="field">Bottoms<select id="tryon-bottom">${optionsFor("Bottoms", tryOnBottom)}</select></label>
        ${personPhotoUrl ? `<label class="field slider-field">Clothing size <span id="size-readout">${tryOnScale}%</span><input id="tryon-scale" type="range" min="25" max="78" value="${tryOnScale}"></label>
        <label class="field slider-field">Move horizontally <span id="x-readout">${tryOnHorizontal}%</span><input id="tryon-horizontal" type="range" min="20" max="80" value="${tryOnHorizontal}"></label>
        <label class="field slider-field">Move vertically <span id="y-readout">${tryOnVertical}%</span><input id="tryon-vertical" type="range" min="8" max="76" value="${tryOnVertical}"></label>
        <label class="toggle-field"><input id="remove-background" type="checkbox" checked> Remove plain photo background</label>
        <button id="save-tryon" class="button button-primary save-preview" type="button">Save preview to phone <span>↓</span></button>` : ""}
        <div class="tryon-note"><strong>On-device visual preview.</strong><br>This places the clothing photo over your photo. It is not generative AI, and does not change garment shape or show exact fit. Images are never uploaded.</div>
        ${items.length < 1 ? `<button class="button button-primary" data-action="add-item" style="width:100%;margin-top:14px">Add your first clothing item</button>` : ""}
      </aside>
    </section>`;
  document.querySelector("#tryon-top").addEventListener("change", (event) => { tryOnTop = event.target.value; renderTryOn(); });
  document.querySelector("#tryon-bottom").addEventListener("change", (event) => { tryOnBottom = event.target.value; renderTryOn(); });
  if (personPhotoUrl) {
    const canvas = document.querySelector("#tryon-canvas");
    const redraw = () => drawPersonalTryOn(canvas, top, bottom);
    for (const [id, state, readout] of [
      ["tryon-scale", "scale", "size-readout"],
      ["tryon-horizontal", "horizontal", "x-readout"],
      ["tryon-vertical", "vertical", "y-readout"]
    ]) {
      document.querySelector(`#${id}`).addEventListener("input", (event) => {
        const value = Number(event.target.value);
        if (state === "scale") tryOnScale = value;
        if (state === "horizontal") tryOnHorizontal = value;
        if (state === "vertical") tryOnVertical = value;
        document.querySelector(`#${readout}`).textContent = `${value}%`;
        redraw();
      });
    }
    document.querySelector("#remove-background").addEventListener("change", redraw);
    document.querySelector("#save-tryon").addEventListener("click", () => {
      canvas.toBlob((blob) => {
        if (!blob) return toast("Could not save this preview.");
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "closetly-try-on.png";
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      }, "image/png");
    });
    redraw();
  }
}

function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not read the selected photo."));
    image.src = source;
  });
}

async function removePlainBackground(image) {
  const width = 240;
  const height = Math.min(360, Math.max(100, Math.round(image.height * width / image.width)));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0, width, height);
  const imageData = context.getImageData(0, 0, width, height);
  const pixels = imageData.data;
  const count = width * height;
  let red = 0, green = 0, blue = 0, samples = 0;
  const borderStep = 5;
  for (let x = 0; x < width; x += borderStep) {
    for (const y of [0, height - 1]) {
      const offset = (y * width + x) * 4;
      red += pixels[offset]; green += pixels[offset + 1]; blue += pixels[offset + 2]; samples++;
    }
  }
  for (let y = borderStep; y < height; y += borderStep) {
    for (const x of [0, width - 1]) {
      const offset = (y * width + x) * 4;
      red += pixels[offset]; green += pixels[offset + 1]; blue += pixels[offset + 2]; samples++;
    }
  }
  red /= samples; green /= samples; blue /= samples;
  const queue = new Int32Array(count);
  const visited = new Uint8Array(count);
  let head = 0, tail = 0;
  const addPixel = (index) => {
    if (visited[index]) return;
    const offset = index * 4;
    const distance = Math.hypot(pixels[offset] - red, pixels[offset + 1] - green, pixels[offset + 2] - blue);
    if (distance > 47) return;
    visited[index] = 1;
    pixels[offset + 3] = 0;
    queue[tail++] = index;
  };
  for (let x = 0; x < width; x++) { addPixel(x); addPixel((height - 1) * width + x); }
  for (let y = 1; y < height - 1; y++) { addPixel(y * width); addPixel(y * width + width - 1); }
  while (head < tail) {
    const index = queue[head++];
    const x = index % width;
    if (x > 0) addPixel(index - 1);
    if (x < width - 1) addPixel(index + 1);
    if (index >= width) addPixel(index - width);
    if (index < count - width) addPixel(index + width);
  }
  context.putImageData(imageData, 0, 0);
  return canvas;
}

async function drawPersonalTryOn(canvas, top, bottom) {
  if (!personPhotoUrl) return;
  const context = canvas.getContext("2d");
  const width = canvas.width, height = canvas.height;
  context.clearRect(0, 0, width, height);
  try {
    const person = await loadImage(personPhotoUrl);
    const scale = Math.max(width / person.width, height / person.height);
    const cropWidth = width / scale, cropHeight = height / scale;
    context.drawImage(person, (person.width - cropWidth) / 2, (person.height - cropHeight) / 2, cropWidth, cropHeight, 0, 0, width, height);
    const removeBackground = document.querySelector("#remove-background")?.checked ?? true;
    const drawPiece = async (item, kind) => {
      if (!item) return;
      const image = await loadImage(imageUrl(item));
      const source = removeBackground ? await removePlainBackground(image) : image;
      const dress = item.category === "Dresses";
      const targetWidth = width * tryOnScale / 100;
      const targetHeight = targetWidth * (dress ? 1.33 : kind === "top" ? 0.78 : 1);
      const x = width * tryOnHorizontal / 100 - targetWidth / 2;
      const defaultY = dress ? 29 : kind === "top" ? tryOnVertical : Math.min(82, tryOnVertical + 27);
      const y = height * defaultY / 100;
      context.save();
      context.shadowColor = "rgba(25, 30, 20, .17)";
      context.shadowBlur = 7;
      context.shadowOffsetY = 3;
      context.drawImage(source, x, y, targetWidth, targetHeight);
      context.restore();
    };
    await drawPiece(top, "top");
    if (top?.category !== "Dresses") await drawPiece(bottom, "bottom");
  } catch (error) {
    console.error("Could not render try-on preview:", error);
    toast(error.message || "Could not render this photo.");
  }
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

function loadClassifierScripts() {
  if (classifierScripts) return classifierScripts;
  classifierScripts = new Promise((resolve, reject) => {
    const scripts = [
      ["https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js", () => Boolean(window.tf)],
      ["https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1/dist/mobilenet.min.js", () => Boolean(window.mobilenet)]
    ];
    const loadNext = (index) => {
      if (index >= scripts.length) return resolve();
      const [src, isReady] = scripts[index];
      if (isReady()) return loadNext(index + 1);
      const script = document.createElement("script");
      script.src = src;
      script.crossOrigin = "anonymous";
      script.onload = () => isReady() ? loadNext(index + 1) : reject(new Error("The on-device image model did not start."));
      script.onerror = () => reject(new Error("AI model download failed. Check your connection or choose a category manually."));
      document.head.append(script);
    };
    loadNext(0);
  }).then(async () => {
    garmentClassifier = await window.mobilenet.load({ version: 2, alpha: 0.35 });
    return garmentClassifier;
  }).catch((error) => {
    classifierScripts = null;
    throw error;
  });
  return classifierScripts;
}

function categoryFromPrediction(label) {
  const text = label.toLowerCase();
  if (/running shoe|sneaker|shoe|boot|sandal|loafer|high heel|clog|slipper/.test(text)) return "Shoes";
  if (/purse|handbag|backpack|wallet|sunglass|sunglasses|scarf|necklace|jewelry|watch|hat|cap|umbrella|tie|bow tie|belt/.test(text)) return "Accessories";
  if (/gown|wedding dress|dress|kimono|sarong|abaya|frock/.test(text)) return "Dresses";
  if (/jean|jeans|miniskirt|skirt|trouser|pants|shorts|legging/.test(text)) return "Bottoms";
  if (/coat|jacket|cardigan|trench|parka|cloak|poncho|vest|sweater/.test(text)) return "Outerwear";
  if (/jersey|sweatshirt|t-shirt|shirt|blouse|maillot|polo|suit/.test(text)) return "Tops";
  return null;
}

async function detectClothingCategory(file, preview) {
  const status = document.querySelector("#classifier-status");
  status.textContent = "Loading the free on-device vision model… Your photo stays here.";
  try {
    await loadClassifierScripts();
    status.textContent = "Looking at your clothing photo…";
    const predictions = await garmentClassifier.classify(preview, 5);
    const match = predictions
      .map((prediction) => ({ ...prediction, category: categoryFromPrediction(prediction.className) }))
      .find((prediction) => prediction.category);
    const category = match && match.probability >= 0.035
      ? match.category
      : suggestFromFilename(file.name);
    document.querySelector('#item-form [name="category"]').value = category;
    const color = estimateColor(preview);
    if (color && !document.querySelector('#item-form [name="color"]').value) {
      document.querySelector('#item-form [name="color"]').value = color;
    }
    if (match && match.probability >= 0.035) {
      status.textContent = `Detected ${category.toLowerCase()} (${Math.round(match.probability * 100)}% model confidence). Please check before saving.`;
    } else {
      status.textContent = `The AI wasn't sure. Suggested ${category.toLowerCase()} from the filename—please confirm.`;
    }
  } catch (error) {
    console.warn("On-device clothing classification unavailable:", error);
    const category = suggestFromFilename(file.name);
    document.querySelector('#item-form [name="category"]').value = category;
    status.textContent = `AI unavailable. Suggested ${category.toLowerCase()} from filename—please choose the right category.`;
  }
}

function estimateColor(image) {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  const max = Math.max(red, green, blue), min = Math.min(red, green, blue);
  if (max < 48) return "black";
  if (min > 220) return "white";
  if (max - min < 22) return max > 155 ? "grey" : "charcoal";
  if (red > green * 1.24 && red > blue * 1.2) return "red";
  if (green > red * 1.18 && green > blue * 1.05) return "green";
  if (blue > red * 1.12 && blue > green * 1.06) return "blue";
  if (red > 180 && green > 135 && blue < 115) return "tan";
  return "multicolor";
}

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPromptEvent = event;
  document.querySelector("#install-button").hidden = false;
});

if (/Android/i.test(navigator.userAgent)) {
  document.querySelector("#install-button").hidden = false;
}

document.querySelector("#install-button").addEventListener("click", async () => {
  if (!installPromptEvent) {
    toast("In Chrome, tap ⋮ then choose Install app or Add to Home screen.");
    return;
  }
  installPromptEvent.prompt();
  await installPromptEvent.userChoice;
  installPromptEvent = null;
  document.querySelector("#install-button").hidden = true;
});

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("./sw.js").catch((error) => {
    console.warn("Offline app shell could not be installed:", error);
  });
}

document.querySelectorAll(".nav-link").forEach((button) => button.addEventListener("click", () => navTo(button.dataset.view)));
document.body.addEventListener("click", (event) => {
  const action = event.target.closest("[data-action]")?.dataset.action;
  if (action === "add-item") itemDialog.showModal();
  if (action === "outfits") navTo("outfits");
  if (action === "location") locationDialog.showModal();
  if (action === "person-photo") document.querySelector("#person-photo-input").click();
  if (action === "clear-person") {
    if (personPhotoUrl) URL.revokeObjectURL(personPhotoUrl);
    personPhotoUrl = "";
    renderTryOn();
  }
});
document.querySelector("#weather-button").addEventListener("click", () => locationDialog.showModal());
document.querySelector("#weather-shortcut").addEventListener("click", () => locationDialog.showModal());
document.querySelectorAll("[data-close-dialog]").forEach((button) => button.addEventListener("click", () => button.closest("dialog").close()));

const imageInput = document.querySelector("#item-image");
imageInput.addEventListener("change", () => {
  const file = imageInput.files[0];
  if (!file) return;
  document.querySelector("#item-form [name=name]").value = file.name.replace(/\.[^.]+$/, "").replace(/[-_]/g, " ");
  document.querySelector("#item-form [name=category]").value = "";
  const preview = document.querySelector("#image-preview");
  if (preview.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl);
  preview.src = URL.createObjectURL(file);
  preview.dataset.objectUrl = preview.src;
  preview.hidden = false;
  document.querySelector("#upload-title").textContent = file.name;
  detectClothingCategory(file, preview);
});

document.querySelector("#person-photo-input").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file || !file.type.startsWith("image/")) return;
  if (personPhotoUrl) URL.revokeObjectURL(personPhotoUrl);
  personPhotoUrl = URL.createObjectURL(file);
  renderTryOn();
  toast("Your photo is ready. Choose clothes to preview.");
  event.target.value = "";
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
    tryOnTop = item.category === "Tops" || item.category === "Dresses" ? item.id : tryOnTop;
    tryOnBottom = item.category === "Bottoms" ? item.id : tryOnBottom;
    itemDialog.close();
    form.reset();
    document.querySelector("#image-preview").hidden = true;
    const preview = document.querySelector("#image-preview");
    if (preview.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl);
    preview.dataset.objectUrl = "";
    document.querySelector("#upload-title").textContent = "Drop a photo here or browse";
    document.querySelector("#classifier-status").textContent = "AI category detection runs on your device when the model is available.";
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
