# AnyBirdie

[Open the GitHub Pages preview](https://anybirdie.github.io/anybirdie.com/)

The entrance fits one screen. On larger displays, booking is on the left and discovery is on the right. On phones, booking appears above discovery. Contact Support stays along the bottom. The appearance switch saves the selected theme in local storage when available.

Tap the welcome screen or press Enter to skip the intro. The installation banner closes after ten seconds. The live site offers the browser's install prompt when available, with instructions for other browsers.

After the first automatic putt, tilt a supported phone to move the ball. Tap Enable tilt if prompted. The ball resets after dropping into the cup or rolling off the edge. Desktop browsers continue the automatic putt.

The booking card opens Katong and Kitchener in place. Choose a location, select a date and submit to see session times in Singapore time. The ball drops into the cup once the times are ready. Scroll across dates or use the day controls. Select the outlet name to switch locations while keeping the current date. Each location keeps its own selections.

The left light represents Bay 1 and the right light represents Bay 2. Green means available. A hollow light means that bay is unavailable. Tap the lights for details or select the time to choose a bay and mode. When adding another time, reuse the setup from the closest earlier selection if available, or choose a different one. Tap a selected time to edit or remove it. Use Back or Escape to return.

A Suite includes both bays at one outlet. Its own service controls available starts, the minimum duration and any extensions. Use the duration controls to change the length of a session. Each space has an information button. Suite setup preferences are included in the editable notes.

## Support

[Contact Support](https://anybirdie.github.io/anybirdie.com/#support) opens a dedicated chat preview. The four topic replies and the Shop guidance are built into the page. Messages and drafts stay in this tab until the visitor clears the chat or reloads. No live support agent is connected. An explicit email link opens the visitor’s email app, where they can review and send their enquiry to the team.

## Discover

[Discover AnyBirdie](https://anybirdie.github.io/anybirdie.com/#discover) opens the scrolling landing page. The 2026 Year in Review shows 9K+ sessions and 16K+ golfers.

The outlet cards expand to show local street maps with [OpenStreetMap contributor data](https://www.openstreetmap.org/copyright). Google Maps opens in a new tab. The bay photos illustrate seating options without assigning capacities to specific bay numbers.

The amenities carousel and Private Suite previews use pre-rendered WebP illustrations. To rebuild them, install Three.js 0.170.0, esbuild, Playwright and Chrome in your development environment and run `node scripts/render-clubhouse.cjs`. Pass individual names such as `clubs suite-golf` to render a subset. The website does not load Three.js.

The hero shortcuts lead to outlets, amenities, the Private Suite, the shop, coaching enquiries, gift cards, session packages and the booking flow. **Enquire about coaching** opens Support and automatically asks about lesson options, prices and available times. Back returns to Coaching. Location suggestions and franchise proposals open an email draft addressed to the team.

Each Shop card opens a photo, description and **Ask in support chat** button. The button posts one product-specific question to the local guide. The guide suggests details to include and offers an email draft containing the question and any follow-up details. Going back restores the Shop card. Browser history and refresh never post a new question.

The walkthrough adapts the supplied simulator demo. It loads as the section approaches the viewport and includes a text alternative for reduced motion. The arrival scene illustrates access via the booking link and automatic setup before arrival. The shop shows a single [AnyBirdie gift card](assets/discover/gift-card-metal.webp).

The Discover gallery features supplied venue, event and trip photos, including AI-retouched interiors and portraits with altered faces. It keeps both original exterior views. Each WebP in `assets/gallery/photos` has a preview of the same name in `assets/gallery/thumbs`. The standalone HTML reuses its embedded full images for previews. Captions, dimensions and overlapping filters live in `discover.js`. The viewer follows the selected filter for buttons, arrow keys and swipes.

## Live booking

[HyperScheduling 3.1](https://hyperscheduling.com/public-api-docs.md) supplies availability, prices, policies and checkout. `booking-config.js` lists the public channel, resources, published services and both registered callback URLs. The site loads without catalog access. Place IDs are unused. Both outlets offer Course on both bays and a Suite. Only Kitchener Bay 2 has a published Range service.

The date picker and outlet cards are local. Each requested day loads both bay resources and the Suite service in parallel. The selected date loads first, followed by the next date and the previous date when it is bookable. The putting animation runs until those requests finish. The timetable opens on the selected date. Failed neighbouring dates have their own retry controls.

The picker checks proposed items through availability search and retrieves the exact price for the selected duration. Applying or removing a voucher code refreshes the quote and requires fresh agreement to the policies. Account-bound benefits require a verified HyperScheduling session. The public form supports directly redeemable codes.

After quote review, `POST /checkouts` sends the customer details, policy acceptance and registered callbacks together. Only a confirmed response reserves sessions. Services without an online payment requirement can confirm immediately at the quoted price. A payment-at-venue confirmation leaves the balance outstanding. Online payment failures never switch the cart to payment at the venue.

Pending checkout reserves no resources, class seats or voucher value. HyperScheduling verifies payment and checks the entire cart again before confirmation. If the paid cart cannot be confirmed, the service initiates a full refund. The site shows the refund status and checkout reference. Use **Resume payment** or **Cancel checkout** for an unpaid attempt. Use the private management links for confirmed bookings.

### Phone entry and My Bookings

The optional phone field defaults to Singapore (+65). Search the country selector by name or calling code. The site uses the local libphonenumber-js 1.13.19 browser bundle in `assets/vendor/libphonenumber-min.js` to parse local and international numbers. The bundle includes its licenses and the standalone export embeds it.

Submitting checkout saves the entered name, email, phone, country selection and personal notes in local storage for the next booking on this browser. Anyone using the same browser profile can see those details. **Clear saved details** on the review form removes them. Suite setup notes are generated for the current sessions. Voucher codes and policy acceptance do not carry over to the next booking.

After confirmation, each session has a private HyperScheduling link and a copy button. Open the original link to add a session to IAM or set a four-digit PIN. Keep a copy for PIN resets. Set the same PIN on each booking you want to retrieve together, including older bookings.

[My Bookings](https://anybirdie.github.io/anybirdie.com/#my-bookings) finds bookings by email or international phone and PIN. Each complete search adds matching bookings to the same browser library, including searches using different PINs for the same number. Matching booking IDs refresh in place. Empty, failed and incomplete searches leave the list intact. Original confirmation links stay available for PIN setup and resets. The lookup form never writes the PIN, contact or lookup token to storage. The checkout autofill settings above are separate.

**Upcoming** shows any live sessions followed by the next sessions in order. **Past** shows completed sessions newest first, with cancelled bookings in a separate disclosure. The search icon filters either tab by venue, session, date or booking reference.

Select a session to open **Booking details** and choose **Download invoice**. AnyBirdie generates a one-session PDF in the browser using the bundled pdf-lib 1.17.1. Imported bookings use the current HyperScheduling response. Local confirmations use the accepted per-session quote and checkout payment status captured at confirmation. These are AnyBirdie session invoices with a booking-based reference. HyperScheduling does not supply a tax invoice or tax breakdown through the customer API. For older links without a price, import the booking with its PIN or request an invoice by email. The request opens an unsent draft without the private URL.

The browser library has no automatic expiry. It lasts while the browser retains site data. Anyone with access to the browser profile can manage saved sessions, subject to current HyperScheduling permissions. **Forget saved bookings** removes the list and local links without changing bookings. AnyBirdie currently has no account session. When adding website sign-out, dispatch `window.dispatchEvent(new Event("anybirdie:signout"))` to clear this library and stop outstanding requests.

The public channel in `booking-config.js` needs **Allow customer booking management** enabled and the exact origin `https://anybirdie.github.io` registered, plus each preview origin. See [HyperScheduling customer management](https://hyperscheduling.com/customer-booking-management.md). The self-hosted customer subset in `assets/vendor/hyperscheduling-bookings.js` combines the 3.3.0 public SDK and its adjacent cache module for classic scripts and offline export. It accepts an explicit retry key, checks pagination before committing, and preserves the import timestamp on individual updates. Changes use the booking’s own token, current version, permissions and server-supplied replacement times.

### Recovery

Session storage in the original browser tab holds private capabilities and the exact request body and key for each in-flight operation. Keep the tab open and never include session contents in logs. Retry interrupted operations using the original request. Refresh and return use the private checkout status endpoint, with five follow-up checks for pending payments or refunds. A missing token requires the original tab or help from AnyBirdie.

Both return and cancellation go to [the confirmation page](https://anybirdie.github.io/anybirdie.com/booking/confirmation). The page discards query parameters. Hosted checkout must return to the initiating origin for browser session recovery. Register each additional HTTPS origin and its exact callback in HyperScheduling before using it for a payment redirect.

### Tests

- Run `node --test tests/booking.test.cjs` on Node 22+ for offline API tests.
- With Playwright and Chrome installed, run `node --test tests/booking-browser.cjs tests/library-browser.cjs tests/shop-browser.cjs`. Set `WEBKIT=1` to run with Playwright WebKit. The suites intercept all network traffic, including booking lookups, booking changes, the callback and provider page. They never book live capacity or transmit enquiries.
- The previous inventory prototype in `backend/` is independent of the public website. No sample inventory is used if the public service fails.

## Preview and export

Use a local HTTP server for layout work. Live requests need a registered origin. GitHub Pages serves the same files from the root of `main`. The [previous design](https://github.com/AnyBirdie/anybirdie.com/tree/backup/pre-entrance-redesign) is preserved on a separate branch.

Run `node scripts/export.mjs` to generate `AnyBirdie.html` in the project root. This standalone copy embeds the images, styles, JavaScript, fonts, and font licenses for offline viewing. Live scheduling and checkout require the hosted site and an internet connection.

## Assets

The [putting green](assets/entrance/putt.svg) and [two-bay simulator](assets/entrance/bays.svg) are SVG illustrations. The site uses the supplied short AnyBirdie wordmarks as outlines and serves [Quicksand](assets/fonts/quicksand-LICENSE.txt) locally for all interface text.
