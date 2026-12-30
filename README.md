# AnyBirdie

[Open the GitHub Pages preview](https://anybirdie.github.io/anybirdie.com/)

The entrance fits one screen. On larger displays, booking is on the left and discovery is on the right. On phones, booking appears above discovery. Contact Support stays along the bottom. The appearance switch saves the selected theme in local storage when available.

The three buttons demonstrate the progress messages and fade into blank black views at `#booking`, `#discover`, and `#support`. This prototype does not place reservations or connect to a support assistant. Use Back or Escape to return. Tap the welcome screen or press Enter to skip the intro.

## Preview and export

Open `index.html` directly in a browser. GitHub Pages serves the same files from the root of `main`. The [previous design](https://github.com/AnyBirdie/anybirdie.com/tree/backup/pre-entrance-redesign) is preserved on a separate branch.

Run `node scripts/export.mjs` to generate `AnyBirdie.html` in the project root. This standalone copy embeds the images, styles, JavaScript, fonts, and font licenses for offline use. It does not require any installed packages.

## Assets

The [entrance photos and generation prompts](assets/entrance/README.md) are in `assets/entrance`. The locally served [Quicksand](assets/fonts/quicksand-LICENSE.txt) and [DM Sans](assets/fonts/dmsans-LICENSE.txt) fonts use the SIL Open Font License.
