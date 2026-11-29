# Closetly Android-ready wardrobe app

Closetly is an installable Progressive Web App (PWA) designed for Android phones. It can be installed from Chrome and launched from the home screen. The app shell works offline after the first visit; weather and first-time AI model downloads need an internet connection.

## Run locally

```bash
python -m http.server 8000
```

Open `http://localhost:8000/closetly/` in Chrome. For the published version, open `https://zainali0322.github.io/closetly-fyp/` on your Android phone, then use Chrome's **Install app** prompt or **⋮ → Install app / Add to Home screen**.

## Features

- Add clothing photos from the gallery or camera.
- On-device MobileNet image classification suggests a category and a simple color estimate. Model files load from jsDelivr/Google the first time; the photo itself is processed locally and never sent to the model host. Review the suggestion before saving.
- Store clothes in browser IndexedDB; export labeled images and metadata as JSON.
- Suggest outfit combinations for occasions, using local weather when configured.
- Upload a personal photo and overlay selected wardrobe images as a tunable visual preview. Plain backgrounds can be removed locally; save the composite image to the phone.
- Installable home-screen PWA with an offline-cached app shell.

## Honest limitations

The try-on is a local 2D photo composite, not a generative virtual try-on or 3D garment fitting system. Placement/size controls help line clothing images up with the person's photo, but the app does not reshape garments around a body and cannot guarantee fit. MobileNet is a general image classifier rather than a fashion-specific model, so categories should be checked. The JSON export creates training examples but does not train a model.

Wardrobe photos are kept in the current browser profile. Clearing browser data removes them; deleting a wardrobe item is available in the app.
