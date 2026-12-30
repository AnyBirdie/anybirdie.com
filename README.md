# AnyBirdie

[Open the GitHub Pages preview](https://anybirdie.github.io/anybirdie.com/)

The entrance fits one screen. On larger displays, booking is on the left and discovery is on the right. On phones, booking appears above discovery. Contact Support stays along the bottom. The appearance switch saves the selected theme in local storage when available.

Booking and discovery navigate immediately with a fade. Only support shows progress text. All three destinations are blank black previews at `#booking`, `#discover`, and `#support`. This prototype does not place reservations or connect to a support assistant. Use Back or Escape to return. Tap the welcome screen or press Enter to skip the intro.

## Preview and export

Open `index.html` directly in a browser. GitHub Pages serves the same files from the root of `main`. The [previous design](https://github.com/AnyBirdie/anybirdie.com/tree/backup/pre-entrance-redesign) is preserved on a separate branch.

Run `node scripts/export.mjs` to generate `AnyBirdie.html` in the project root. This standalone copy embeds the images, styles, JavaScript, fonts, and font licenses for offline use. It does not require any installed packages.

## Assets

The [putting green](assets/entrance/putt.svg) and [two-bay simulator](assets/entrance/bays.svg) are SVG illustrations. The site uses the supplied short AnyBirdie wordmarks, converted to outlines with [Quicksand](assets/fonts/quicksand-LICENSE.txt), and locally served [DM Sans](assets/fonts/dmsans-LICENSE.txt) for interface text.
