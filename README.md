# AnyBirdie

[Open the GitHub Pages preview](https://anybirdie.github.io/anybirdie.com/)

The entrance fits one screen. On larger displays, booking is on the left and discovery is on the right. On phones, booking appears above discovery. Contact Support stays along the bottom. The appearance switch saves the selected theme in local storage when available.

Tap the welcome screen or press Enter to skip the intro. The installation banner closes after ten seconds. The live site offers the browser's install prompt when available, with instructions for other browsers.

After the first automatic putt, tilt a supported phone to move the ball. Tap Enable tilt if prompted. The ball resets after dropping into the cup or rolling off the edge. Desktop browsers continue the automatic putt.

The booking card opens Katong and Kitchener in place. Choose a location, select a date and submit to see session times in Singapore time. The ball drops into the cup once the times are ready. Scroll across dates or use the day controls. Select the outlet name to switch locations while keeping the current date. Each location keeps its own selections.

The left light represents Bay 1 and the right light represents Bay 2. Green means available. A hollow light means that bay is unavailable. Tap the lights for details or select the time to choose a bay and mode. When adding another time, reuse the setup from the closest earlier selection if available, or choose a different one. Tap a selected time to edit or remove it. Use Back or Escape to return.

A Suite includes both bays at one outlet. Each eligible start has three consecutive hours available on both bays. Use the duration controls to add or remove whole hours, or choose the next time to extend by an hour. The minimum stays at three hours. Tap any covered time to edit the entire selection. The setup preference can be Golf, Karaoke, Movie, Presentation or F1. Each space has an information button in the time picker.

Run `node --test backend/*.test.mjs` to check the availability service and Suite rules. The client checks both dates for overnight selections. A future booking service must recheck availability and reserve both bays for all covered hours in one transaction.

GitHub Pages and the standalone file show **sample times**. Nothing is booked or held.

## Support

[Contact Support](https://anybirdie.github.io/anybirdie.com/#support) opens a dedicated chat preview. The four topic replies are built into the page. Typed messages and drafts stay in memory until the visitor clears the chat or reloads. No message is delivered through the preview. An explicit email link opens the visitor’s email app, where they can review and send a message to the team.

## Discover

[Discover AnyBirdie](https://anybirdie.github.io/anybirdie.com/#discover) opens the scrolling landing page. The 2026 figures are illustrative estimates based on 265 days, nine booked hours per day, three groups per hour, one game per group and two visitors per group. Repeat visits count separately.

The hero shortcuts lead to the shop, coaching enquiries, gift cards, session packages and the booking flow. Location suggestions, coaching enquiries, franchise proposals and order requests open an email draft addressed to the team. Visitors send the draft in their own email app. The site does not store submissions or collect payments.

The walkthrough adapts the supplied simulator demo. It loads as the section approaches the viewport and includes a text alternative for reduced motion. The arrival scene illustrates access via the booking link and automatic setup before arrival. The shop shows a single [AnyBirdie gift card](assets/discover/gift-card-metal.webp). The lifestyle and pantry concepts are generated illustrations. The gallery identifies illustrative bay assignments separately from the two outlet exteriors.

## Availability

The public client reads the `availability-api` meta tag in `index.html`. With no URL configured, a browser worker generates one-hour examples for both locations. With an endpoint set, the client sends `GET /api/availability?venue=katong&date=2027-01-03`. A failed live request presents a retry option and never substitutes sample data.

The independent, read-only Node service in `backend/server.mjs` uses a worker thread to read the new site's daily inventory. Run the tests with `node --test backend/server.test.mjs`. For a server deployment, set `ANYBIRDIE_INVENTORY` to a private folder outside this public repository, then run `node backend/server.mjs` on Node 22 or newer. The service listens on `127.0.0.1:8787` by default. Set `HOST`, `PORT` and `ANYBIRDIE_ORIGIN` as needed. The default browser origin is `https://anybirdie.github.io`. Supply the service's full HTTPS endpoint in the meta tag when the inventory feed and host are ready.

The inventory source writes one JSON array per venue and local date, such as `katong/2027-01-03.json` or `kitchener/2027-01-03.json`. Each record describes one bay at one time. The worker groups the available records by start time. Slots sharing a start time must share an end time. Times use 24-hour Singapore wall time.

```json
[
  { "start": "10:00", "end": "11:00", "bay": 1, "modes": ["course"], "available": false },
  { "start": "10:00", "end": "11:00", "bay": 2, "modes": ["course", "range"], "available": true }
]
```

An empty array represents a fully unavailable day. A missing file or invalid inventory returns an error. The endpoint only returns the venue, date and available session choices.

## Preview and export

Use a local HTTP server for the source files so the browser can load the availability worker. GitHub Pages serves the same files from the root of `main`. The [previous design](https://github.com/AnyBirdie/anybirdie.com/tree/backup/pre-entrance-redesign) is preserved on a separate branch.

Run `node scripts/export.mjs` to generate `AnyBirdie.html` in the project root. This standalone copy embeds the images, styles, JavaScript, fonts, and font licenses for offline use. It does not require any installed packages.

## Assets

The [putting green](assets/entrance/putt.svg) and [two-bay simulator](assets/entrance/bays.svg) are SVG illustrations. The site uses the supplied short AnyBirdie wordmarks as outlines and serves [Quicksand](assets/fonts/quicksand-LICENSE.txt) locally for all interface text.
