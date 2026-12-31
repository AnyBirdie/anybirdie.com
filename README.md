# AnyBirdie

[Open the GitHub Pages preview](https://anybirdie.github.io/anybirdie.com/)

The entrance fits one screen. On larger displays, booking is on the left and discovery is on the right. On phones, booking appears above discovery. Contact Support stays along the bottom. The appearance switch saves the selected theme in local storage when available.

Tap the welcome screen or press Enter to skip the intro. The installation banner closes after ten seconds. The live site offers the browser's install prompt when available, with instructions for other browsers.

After the first automatic putt, tilt a supported phone to move the ball. Tap Enable tilt if prompted. The ball resets after dropping into the cup or rolling off the edge. Desktop browsers continue the automatic putt.

The booking card opens Katong and Kitchener in place. Choose a location, select a date and submit to see session times in Singapore time. The ball drops into the cup once the times are ready. Scroll across dates or use the day controls. Select the outlet name to switch locations while keeping the current date. Each location keeps its own selections.

The left light represents Bay 1 and the right light represents Bay 2. Green means available. A hollow light means that bay is unavailable. Tap the lights for details or select the time to choose a bay and mode. When adding another time, reuse the setup from the closest earlier selection if available, or choose a different one. Tap a selected time to edit or remove it. Use Back or Escape to return.

A Suite includes both bays at one outlet. Its own service controls available starts, the minimum duration and any extensions. Use the duration controls to change the length of a session. Each space has an information button. Suite setup preferences are included in the editable notes.

## Support

[Contact Support](https://anybirdie.github.io/anybirdie.com/#support) opens a dedicated chat preview. The four topic replies are built into the page. Typed messages and drafts stay in memory until the visitor clears the chat or reloads. No message is delivered through the preview. An explicit email link opens the visitor’s email app, where they can review and send a message to the team.

## Discover

[Discover AnyBirdie](https://anybirdie.github.io/anybirdie.com/#discover) opens the scrolling landing page. The 2026 figures are illustrative estimates based on 265 days, nine booked hours per day, three groups per hour, one game per group and two visitors per group. Repeat visits count separately.

The hero shortcuts lead to the shop, coaching enquiries, gift cards, session packages and the booking flow. Location suggestions, coaching enquiries, franchise proposals and order requests open an email draft addressed to the team. Visitors send the draft in their own email app. The site does not store submissions or collect payments.

The walkthrough adapts the supplied simulator demo. It loads as the section approaches the viewport and includes a text alternative for reduced motion. The arrival scene illustrates access via the booking link and automatic setup before arrival. The shop shows a single [AnyBirdie gift card](assets/discover/gift-card-metal.webp). The lifestyle and pantry concepts are generated illustrations. The gallery identifies illustrative bay assignments separately from the two outlet exteriors.

## Live booking

[HyperScheduling’s public API](https://hyperscheduling.com/public-api-docs.md) supplies availability, prices, policies, holds and bookings. `booking-config.js` lists the public channel, per-outlet resources, published services and both callback URLs. The site loads without catalog access. Place IDs are unused. Course is available for both bays at each outlet. Only Kitchener Bay 2 has a published Range service.

The date picker and outlet cards are local. Each requested day loads both bay resources and the Suite service in parallel. The picker checks proposed items through availability search and retrieves an exact price for the selected duration. A session in the cart does not reserve capacity. The quote is reviewed before customer details and policy acceptance go to the hold endpoint.

The booking service decides whether online payment is required. A payment-at-venue confirmation leaves the balance outstanding. The app never substitutes another booking route for an online checkout failure. Use **Release hold** to abandon an open hold. A confirmed booking must be managed using its private link.

Recovery uses session storage in the original browser tab. Do not share that session or include it in logs. Hold and checkout requests persist the exact body and key before transmission. Keep the tab open to recover after a disconnect. Both return and cancellation go to [the confirmation page](https://anybirdie.github.io/anybirdie.com/booking/confirmation). The page discards query parameters and requests private status. Hosted checkout must return to the initiating origin for browser session recovery. Register each additional HTTPS origin and its exact callback in HyperScheduling before using it for a payment redirect.

### Tests

- Run `node --test tests/booking.test.cjs` on Node 22+ for offline API tests.
- With Playwright and Chrome installed, run `node --test tests/booking-browser.cjs`. Set `WEBKIT=1` to run with Playwright WebKit. The suite intercepts all network traffic, including the callback and provider page. It never books live capacity.
- The previous inventory prototype in `backend/` is independent of the public website. No sample inventory is used if the public service fails.

## Preview and export

Use a local HTTP server for layout work. Live requests need a registered origin. GitHub Pages serves the same files from the root of `main`. The [previous design](https://github.com/AnyBirdie/anybirdie.com/tree/backup/pre-entrance-redesign) is preserved on a separate branch.

Run `node scripts/export.mjs` to generate `AnyBirdie.html` in the project root. This standalone copy embeds the images, styles, JavaScript, fonts, and font licenses for offline viewing. Live scheduling and checkout require the hosted site and an internet connection.

## Assets

The [putting green](assets/entrance/putt.svg) and [two-bay simulator](assets/entrance/bays.svg) are SVG illustrations. The site uses the supplied short AnyBirdie wordmarks as outlines and serves [Quicksand](assets/fonts/quicksand-LICENSE.txt) locally for all interface text.
