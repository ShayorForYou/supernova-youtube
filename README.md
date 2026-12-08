<h1><img src="icons/48.png" width="32" height="32" alt="" align="top"> Supernova for YouTube</h1>

More than 90 small, optional tweaks for YouTube: playback speed and volume on the mouse wheel, default quality, thumbnail and channel filters, comment tools, extra player buttons, a cleaner page. Everything is off until you turn it on.

Available as an extension for Chrome and Firefox and as a userscript for Tampermonkey.

![The settings page](docs/settings.png)

## A continuation of Nova YouTube

Supernova continues [Nova YouTube](https://github.com/raingart/Nova-YouTube-extension) by raingart, whose extension is built on Manifest V2, which current Chrome no longer runs. The plugins are the same; this project repairs and repackages them:

- **Works in current Chrome.** The extension is rewritten for Manifest V3 (Chrome 111 or newer).
- **Fixed for today's YouTube.** Thumbnail filters, title and channel blocking, the compact header and other plugins are updated for the current page markup. About a hundred code errors found by the linter are fixed.
- **New settings page.** All plugins on one screen, in columns by part of the page, one line each, as in Nova. A note says what a plugin or option does when the pointer rests on its title; "Details" writes it under every title. Search, an "enabled" filter, light and dark themes, full keyboard and screen reader support.
- **Light on the page.** Only the plugins you turned on are loaded into a YouTube page; with none on, nothing is. The build removes comments and everything only the settings page needs, which leaves less than a third of the code. Plugins that wait for parts of the page share one observer instead of one each.
- **No third-party services.** No remote switch, no shared API keys, no external error form. Plugins that need the YouTube Data API use your own key.
- **Built and tested automatically.** Every release is linted, built and run in a browser by GitHub Actions before it is published.

## Install

Pick one. Do not enable both at once.

### Chrome extension

1. Download `supernova-youtube.zip` from the [latest release](https://github.com/ShayorForYou/supernova-youtube/releases/latest) and unpack it to a folder you will keep.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unpacked folder.
4. The settings page opens. Enable the plugins you want and press **Save**. Reload the YouTube tabs that are already open.

To update, replace the contents of the folder with the new release and press the reload button of the extension on `chrome://extensions`. Settings are kept.

Later the settings open from the spark button in the top bar of YouTube, next to your account buttons, or from the icon of the extension in the browser toolbar. The button can be hidden in **Other → Hide the Supernova button**.

The extension asks to read and change data on youtube.com: it loads the plugins you enabled into YouTube pages, and nothing else.

Works the same way in Edge, Brave, Vivaldi and other Chromium browsers.

### Userscript (Tampermonkey)

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. In Chrome, open `chrome://extensions`, open the details of Tampermonkey and turn on **Allow User Scripts** (in older versions of Chrome: **Developer mode**). Without it Chrome does not run userscripts.
3. Open [supernova.user.js](https://github.com/ShayorForYou/supernova-youtube/releases/latest/download/supernova.user.js). Tampermonkey offers to install it.
4. Open YouTube and click the spark button in its top bar, or click the Tampermonkey icon and choose **Supernova for YouTube → Settings**. Enable the plugins you want and press **Save**. Reload YouTube.

Tampermonkey updates the script from the latest release by itself. To move or back up your settings, open the settings page and use **Other → Import / Export**. The file is the same as the one of the extension.

### Firefox extension

Needs Firefox 140 or newer. Firefox installs for good only extensions signed by Mozilla, and this one is not in its store yet. Until then, use the userscript in Firefox, or load the extension for one session:

1. Download `supernova-youtube-firefox-v<version>.zip` from the [latest release](https://github.com/ShayorForYou/supernova-youtube/releases/latest).
2. Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and choose the zip.

Firefox removes a temporary add-on when it closes. The Firefox build is the same extension with another `manifest.json`: `npm run build` makes it in `dist/firefox/`.

## Development

Needs Node.js 22 or newer.

```sh
npm ci
npm run build      # dist/extension/, dist/*.zip, dist/supernova.user.js, dist/pages/
npm run check      # lint + build + unit tests + end-to-end tests
```

| Command | What it does |
| --- | --- |
| `npm run build` | Builds everything to `dist/` |
| `npm run sync` | Updates `manifest.json` from `package.json` (version) and `js/plugins-index.js` from `js/plugins.js` (plugin list) |
| `npm run lint` | ESLint |
| `npm test` | Unit tests: settings migration, manifest, plugin metadata, locales |
| `npm run test:e2e` | The built extension and userscript in Chromium against a local stand-in for YouTube. No network. First run: `npx playwright install chromium` |
| `npm run test:live` | The built extension on the real YouTube. Reports plugin errors and selectors that no longer match. Not a part of CI: YouTube changes without notice |

To try a change, run `npm run build`, load `dist/extension` as an unpacked extension and press its reload button after every build.

`npm run test:live` takes options: `--only=video-rate,thumbs-hide` (plugin ids), `--pages=watch,results,channel,home,playlist,embed`, `--audit` (list the selectors that found nothing), `--headed`, `--wait=15`, `--browser="/path/to/Brave Browser"` (another Chromium-based browser).

### Greasy Fork

The userscript can be posted to [Greasy Fork](https://greasyfork.org) as it is built. Its rules require code that is not minified, "with whitespace and variable names retained": the build removes only comments from the userscript and keeps the code as it is written.

1. **Post a script**: paste `supernova.user.js` from the latest release. Greasy Fork replaces `@updateURL` and `@downloadURL` with its own.
2. In **Additional info**, paste [docs/greasyfork.md](docs/greasyfork.md) (Markdown) and add [docs/settings.png](docs/settings.png) as a screenshot.
3. In the **Admin** tab of the script, set **Sync** to `https://github.com/ShayorForYou/supernova-youtube/releases/latest/download/supernova.user.js`, automatic. Every release then reaches Greasy Fork by itself.

### Firefox Add-ons

1. Sign in at [addons.mozilla.org/developers](https://addons.mozilla.org/developers/) and choose **Submit a New Add-on**, **On this site**.
2. Upload `supernova-youtube-firefox-v<version>.zip` from the release. For compatibility leave only **Firefox**: the add-on is not tested on Android.
3. To the question about source code answer **Yes** and upload **Source code (zip)** of the same release.
4. Fill in the listing and the notes to reviewer from [docs/firefox-addon.md](docs/firefox-addon.md).

A new version: **Upload New Version** on the page of the add-on, with the same two files.

### Where things are

- [plugins/](plugins) - the plugins. Each file registers one plugin: its id, the pages it runs on, the code and its options.
- [plugins/NOVA.js](plugins/NOVA.js) - the library the plugins share.
- [js/plugins.js](js/plugins.js) - the list of plugins and the code that runs them. Add a new plugin file to the list here; `manifest.json` and the userscript follow on build.
- [js/main.js](js/main.js) - starts the plugins in the page. [js/bridge.js](js/bridge.js) passes the settings to it from the extension storage.
- [js/background.js](js/background.js) - the service worker: first-run page, migration of settings on update, and it registers the page scripts of the enabled plugins (they are not listed in `manifest.json`). It finds them in [js/plugins-index.js](js/plugins-index.js), which `npm run sync` makes.
- [js/libs/settings-button.js](js/libs/settings-button.js) - the button in the top bar of YouTube that opens the settings. The same for the extension and the userscript.
- [icons/icon.svg](icons/icon.svg) - the logo. The PNG files and the favicon are rendered from it.
- [js/optionsBilder.js](js/optionsBilder.js) - builds the settings form from the plugins. [html/options.html](html/options.html) is the settings page of the extension.
- [Userscript/](Userscript) - the parts that exist only in the userscript: the header, the entry point and the script of its settings page.
- [scripts/build.mjs](scripts/build.mjs) - the build. [scripts/slim.mjs](scripts/slim.mjs) makes the scripts of the page small: in `dist/extension` they have no comments and no texts and options of plugins, which go to `js/plugins-meta.js` for the settings page. The source folder still works as an unpacked extension, with every file as it is.
- [tests/](tests) - the tests.

A new plugin starts from [plugins/plugin_example.js](plugins/plugin_example.js).

### Release

1. Set the new version in `package.json`, run `npm run sync`, commit.
2. Push a tag with the same version: `git tag v1.1.0 && git push origin v1.1.0`.

The [release workflow](.github/workflows/release.yml) checks the code, publishes a GitHub Release with the extension and the userscript, and publishes the settings page of the userscript to GitHub Pages.

One-time setup of the repository (already done here, needed again in a copy):

1. **Settings → Pages → Source: GitHub Actions**.
2. **Settings → Environments → github-pages → Deployment branches and tags**: add the tag rule `v*`. Without it the settings page is not published from a release tag.

In a fork under another name nothing has to be edited: on GitHub Actions the links inside the userscript (updates, settings page, issues) are taken from the repository where the build runs. For a local build, set `repository` in `package.json`. To host the settings page elsewhere, set the environment variable `NOVA_SETTINGS_PAGE` to its address, ending with `/`.

## Compatibility with other scripts

Other scripts can read the settings (the userscript only):

```js
window.nova_settings
```

## License

[Apache-2.0](LICENSE). Supernova is maintained by [ShayorForYou](https://github.com/ShayorForYou). It is based on Nova YouTube by raingart: see [NOTICE](NOTICE).
