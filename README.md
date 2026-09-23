# AnyBirdie landing page

A static, responsive landing page ready for GitHub Pages. The page includes an animated welcome, a golf hero, a circular service carousel, a guided chat interface, and a contact footer.

## Preview

Open `index.html` in a browser, or serve the folder locally with `python -m http.server 8000` and visit `http://localhost:8000`.

## Publish with GitHub Pages

In the repository settings, open **Pages**, select **Deploy from a branch**, and choose the root of the default branch. The `.nojekyll` file keeps the static assets available as-is.

## Before launch

- Service card links are intentionally placeholders (`href="#"`), as requested.
- The chat answers common questions locally. It collects booking details and opens a prefilled email to `team@anybirdie.com`; it does not check availability or confirm a reservation. Connecting a live AI assistant or direct booking system would require a server or hosted API.
- The site uses the current AnyBirdie site's Roc Grotesk font loader when available, with DM Sans as a fallback.
- Photos were downloaded from the public AnyBirdie site for local hosting on GitHub Pages.
