# Closetly

A local-first wardrobe and outfit-planning web app. Clothing photos and wardrobe details are stored in the browser's IndexedDB; the app does not upload them to a server. Weather lookup uses the free Open-Meteo geocoding and forecast APIs.

## Run

Open `index.html` from a local web server (IndexedDB and browser modules work most reliably over localhost):

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000/closetly/`.

## Current features

- Add, browse, search, filter and remove clothing items.
- Local image storage that persists after refreshing the page.
- Export labeled wardrobe photos and metadata as JSON for model-training workflows.
- Outfit suggestions based on item category, occasion, warmth and current weather.
- City-based current weather lookup with no API key.
- A simple 2D mannequin preview using selected wardrobe photos.

The try-on is a visual mock-up, not a photorealistic 3D garment simulation. Category selection is manual, with a filename-based suggestion when adding an item. Dataset export provides labeled examples; it does not train a model in the browser. Real AI image classification, generative virtual try-on and 3D body fitting require additional models and compute.
