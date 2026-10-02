# AnyBirdie landing page

A static, responsive landing page ready for GitHub Pages. The page includes an animated welcome, a golf hero, a seven-service circular carousel, a guided chat interface, an editorial photo gallery, and a contact footer.

## Preview

Open `index.html` in a browser, or serve the folder locally with `python -m http.server 8000` and visit `http://localhost:8000`.

## Publish with GitHub Pages

In the repository settings, open **Pages**, select **Deploy from a branch**, and choose the root of the default branch. The `.nojekyll` file keeps the static assets available as-is.

## Before launch

- Service card links are intentionally placeholders (`href="#"`), as requested.
- The chat answers common questions locally. It collects booking details and opens a prefilled email to `team@anybirdie.com`; it does not check availability or confirm a reservation. Connecting a live AI assistant or direct booking system would require a server or hosted API.
- The site uses the current AnyBirdie site's Roc Grotesk font loader when available, with DM Sans as a fallback.
- The hero uses the photo supplied by AnyBirdie. Service cards use original SVG illustrations and no existing photos.
- The gallery uses photos from [AnyBirdie’s public site](https://www.anybirdie.com/). Exterior photos link to the Kitchener and Katong outlets; interior captions describe suite features available at both locations without assigning the photo to a specific outlet.
- The illustrated cards respond subtly to pointer movement. On supported phones, visitors can select **Enable Motion** to let the illustration and hero golf ball respond to device orientation. Reduced-motion settings disable the effect.

## Service technology references

- [GSPro](https://gsprogolf.com/) documents its course library, realistic ball physics, and local multiplayer formats.
- [Uneekor VIEW](https://uneekor.ae/software/view/) documents its virtual driving range, shot and ball-flight data, and Club Optix impact replay.
