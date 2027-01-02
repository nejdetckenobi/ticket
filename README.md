# TicketToken

TicketToken creates event invitations as signed QR codes and checks them at the
door with a phone camera. It is a static web app: there is no server and no
account, and data stays on the device unless you connect a Google Sheets file.

![The Home, Create and Scan screens](docs/screenshots/overview.png)

- Every invitation is a ticket image with the event name, the guest's name and a
  signed QR code.
- Scanning shows right away whether an invitation is valid, already used, or for
  another event.
- Valid scans are kept on the device, can be exported as CSV, and can also be
  added to a Google Sheets file.
- The app can be installed on the home screen. After it has been opened once with
  a connection, it also creates and scans invitations offline. Only Google Sheets
  needs a connection.
- The app is available in English, Turkish, German, French, Russian, Arabic,
  Japanese, Simplified Chinese, Korean and Spanish.

## Using the app

### 1. Set up the event

<img src="docs/screenshots/settings.png" alt="The Settings screen" width="300">

Open **Settings**, enter an event name and select **Save settings**. The key
that signs the invitations is created automatically.

| Setting | What it does |
| --- | --- |
| Event name | Printed on new invitations. A scanning device rejects invitations for other events; leave it empty there to accept every event. |
| Key | Signs and checks the invitations. It is random and cannot be entered by hand. **Renew key** replaces it; invitations created before that are no longer valid. |
| Transfer settings | Exports the saved settings, including the key, to a JSON file and imports them on another device. |
| QR artwork | Optional image that is blended into the QR codes. |
| Wait between scans | Pause after a valid scan, 5 seconds by default. |
| Prevent duplicate validation | Rejects an invitation that was scanned before. Off by default. |
| Storage | Where valid scans are saved: only on this device, or also in Google Sheets. |
| Language | The browser's language by default, or English when it is not available. |
| Dark mode | Switches the app to dark colors. On by default. |

Every scanning device needs the key of the device that creates the invitations:
select **Export settings** there and **Import settings** on the others. Do this
again after renewing the key. Share the file only with the people who run the
event. **Anyone who has it can create valid invitations.**

### 2. Create invitations

<img src="docs/screenshots/invitation.png" alt="An invitation for Alice Carter to the Summer Party" width="240">

Open **Create**, write the guest's name on the ticket and select **Create
invitation**. The ticket image is shared through the device's share menu, or
downloaded when the browser cannot share files.

Every invitation has its own ID, so two guests with the same name get different
invitations. Creating one again for the same guest gives a second valid
invitation; it does not replace the first.

### 3. Scan at the door

Open **Scan**, allow camera access and point the camera at the QR code. The
ticket on the screen changes its color to show the result:

![Scan results: waiting, valid, already validated and wrong event](docs/screenshots/scan-results.png)

| Color | Result | Meaning |
| --- | --- | --- |
| Green | Valid | The invitation was accepted. A shrinking circle shows when the next scan is possible. |
| Yellow | Already validated | The invitation was scanned before. |
| Yellow | Not validated | The duplicate check failed, so the invitation was not accepted. Scan it again. |
| Yellow | Valid, but not saved | The invitation is valid, but at least one storage could not be written. The message names it. |
| Red | Invalid invitation | The QR code was not signed with the key of this device. Import the settings of the device that created it. |
| Red | Wrong event | The invitation belongs to another event. |

To scan the same code twice in a row, move it out of the picture first.

### 4. Review the scans

<img src="docs/screenshots/history.png" alt="The History screen in dark and light mode" width="560">

**History** lists the valid scans of this device. **Export CSV** saves them with
the columns `event`, `full_name` and `scanned_at`.

## Scanning with several devices

With **This device** as storage, each device only knows its own scans, so the
same invitation is accepted once per device. To share scans, use the same Google
Sheets file on all devices and turn on **Prevent duplicate validation**.

Two devices that scan the same invitation at the same moment can still both
accept it, because the check and the write are separate requests.

In **Settings > Storage**, choose **Google Sheets**, then **Connect and choose
spreadsheet**. Only native Google Sheets files can be selected, not uploaded
`.xlsx` files. Scans are added to the first worksheet in the columns `event`,
`full_name`, `scanned_at` and `token`.

Google access lasts about an hour. Five minutes before it ends, the app tries to
renew it in a popup, so allow popups for the site on scanning devices. If that
fails, the Scan screen shows a **Reconnect Google** button. You also have to
reconnect after reloading the page.

Google Sheets cannot be used offline: with **Prevent duplicate validation** on,
invitations are not accepted until the connection is back; with it off, they are
accepted but not added to the sheet.

## Security and privacy

- Invitations are signed with HMAC-SHA256. Changing the name or the event makes
  an invitation invalid.
- They are signed, not encrypted: anyone who scans the QR code can read the
  guest's name and the event name.
- A copied invitation is still valid. Only the duplicate check stops it from
  being used twice.
- Settings, including the key, and the history are stored unencrypted in the
  browser's local storage. Camera images never leave the device.
- Google access tokens are kept in memory only. The app requests the
  `drive.file` scope, which covers only the files that the user selects.

## Development

The app is plain HTML, CSS and JavaScript modules, with no build step and no
packages to install.

```bash
python3 -m http.server
```

Then open <http://localhost:8000>. Opening `index.html` directly does not work,
because browsers do not load JavaScript modules from `file://` URLs. The camera
works only on HTTPS or `localhost`.

Offline support is off during development, because only the deployment build
creates `sw.js`.

Run the tests with Node.js 22.7 or later:

```bash
node --test
```

| Path | Contents |
| --- | --- |
| `index.html`, `styles.css` | All screens and their styles |
| `theme-loader.js` | Applies the saved theme before the page is drawn |
| `js/main.js` | Tabs and event listeners |
| `js/token.js` | Signs and verifies invitations |
| `js/generate.js`, `js/qr-image.js`, `js/ticket-image.js` | Create the QR code and the ticket image |
| `js/scanner.js`, `js/validation.js` | Read the camera and check invitations |
| `js/dialog.js` | Error and confirmation dialogs |
| `js/i18n.js`, `js/locales/` | Languages and translations |
| `js/google.js` | Google sign-in, file picker and Sheets requests |
| `js/store.js`, `js/settings.js`, `js/history.js` | Local storage, settings and history |
| `scripts/service-worker.js` | Keeps the app's files for offline use |
| `scripts/generate-google-config.mjs` | Creates the Google configuration during deployment |
| `tests/` | Tests |

### Translations

The English texts in `index.html` and in the `t()` calls are the keys of the
files in `js/locales/`. When you change or add a text, update every file; the
tests report missing and unused ones. To add a language, also add it to
`js/i18n.js`, to the list in `index.html` and to `scripts/service-worker.js`. The
legal pages are in English only.

### Libraries

[QRious](https://github.com/neocotic/qrious) draws plain QR codes and
[qart.js](https://github.com/kciter/qart.js) draws those with artwork.
[jsQR](https://github.com/cozmo/jsQR) reads them, and
[CryptoJS](https://github.com/brix/crypto-js) signs them. They are loaded from
jsDelivr at pinned versions and checked with the `integrity` hashes in
`index.html`; update the hash and the address in `scripts/service-worker.js`
together with the version. The icons come from Font Awesome on cdnjs.

## Deployment

Any static host with HTTPS works. The repository is prepared for Netlify:
`netlify.toml` creates `google-config.js` from environment variables, creates
`sw.js` from `scripts/service-worker.js`, and publishes the project directory.

On another host, run the same commands for every deployment. With a connection
the app always loads the deployed files; `sw.js` keeps a copy for offline use,
which is renewed when `sw.js` changes. Without `sw.js` the app works only online.

### Google configuration

Google Sheets is optional for users, but **the Netlify build fails when these
values are missing**.

1. Create or select a project in Google Cloud Console.
2. Enable the **Google Picker API** and the **Google Sheets API**.
3. Configure an OAuth consent screen.
4. Create an OAuth client ID of type **Web application** and add every deployed
   HTTPS origin to its authorized JavaScript origins.
5. Create an API key and restrict it to the deployed origins and the Google
   Picker API.
6. In Netlify, add these variables under **Project configuration > Environment
   variables** and make them available to the **Builds** scope:

| Variable | Value |
| --- | --- |
| `GOOGLE_CLIENT_ID` | OAuth client ID |
| `GOOGLE_API_KEY` | API key |
| `GOOGLE_APP_ID` | Numeric Cloud project number |

For local development, copy `google-config.example.js` to `google-config.js` and
fill in the values. Git ignores that file; do not commit it. The values identify
a browser app and are visible to its users, so the origin and API restrictions
above are what prevents misuse.

### Legal pages

The app links to `privacy.html` and `terms.html`. When you change how the app
handles data, update the privacy policy and its effective date.

## License

[GNU General Public License v3.0](LICENSE)
