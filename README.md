# TicketToken

This is a static web application for generating and validating invitation QR
codes, with optional locally stored artwork blended into generated QR images.
Validation history is stored locally by default. It can also append successful
validations to a user-selected Google Sheets spreadsheet.

## Google Sheets setup

1. Create or select a project in Google Cloud Console.
2. Enable **Google Picker API** and **Google Sheets API**.
3. Configure an OAuth consent screen.
4. Create an OAuth 2.0 Client ID of type **Web application** and add every
   deployed HTTPS origin to its authorized JavaScript origins.
5. Create an API key and restrict it to the deployed website origins and the
   Google Picker API.
6. Configure the OAuth Client ID, API key, and numeric Cloud project number as
   described below.

### Netlify deployment

Add these environment variables in **Project configuration > Environment
variables** and make them available to the **Builds** scope:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_API_KEY`
- `GOOGLE_APP_ID`

The build command in `netlify.toml` generates `google-config.js` from those
values before Netlify publishes the site. The generated file is ignored by Git
and must not be committed. A deployment fails early when any value is missing.

### Local development

Copy `google-config.example.js` to `google-config.js` and fill in the local
values. Because `google-config.js` is ignored by Git, those values remain only
on the local machine.

Serve the project directory over HTTP (for example `python3 -m http.server`);
browsers do not load JavaScript modules from `file://` URLs.

Run the tests with `node --test` (Node.js 22.7 or later, no dependencies
required).

These values identify a browser application and are not server-side secrets.
Their origin and API restrictions are still required to prevent unauthorized
use. Google OAuth access tokens are kept in memory only and are never written
to local storage.

The app requests the `drive.file` OAuth scope. Users must select a native
Google Sheets file through the picker; uploaded `.xlsx` files are not accepted.
The first worksheet receives `event`, `full_name`, `scanned_at`, and `token`
columns. When Google storage and duplicate prevention are enabled, that token
column is used for cross-device duplicate checks.

Google access expires after about an hour. The app tries to renew it by itself
five minutes before that. Google only offers a popup for this, so allow popups
for the site on validating devices. When the renewal fails, the validation screen
shows a **Reconnect Google** button.

## Invitations

Invitations are shared or downloaded as a ticket image that shows the event name,
the guest's name and the QR code.

Every generated invitation has its own ID, so guests with the same name get
different invitations. Generating again for the same guest creates another valid
invitation. When an event name is set on the validating device, invitations for
other events are rejected.

Camera access, Google authorization, and Google Picker require the deployed app
to be served from an authorized HTTPS origin (localhost may be used during
development where supported).

The public privacy policy is available at `/privacy.html`. Keep its statements
and effective date in sync with any changes to the application's data handling.
The public Terms of Service are available at `/terms.html`.

## QR libraries

Logo-free QR codes use QRious. When QR artwork is configured, TicketToken uses
[qart.js 1.1.1](https://github.com/kciter/qart.js) to blend the locally
processed image into a high-error-correction QR code. qart.js is distributed
under the [GNU GPL v3](https://github.com/kciter/qart.js/blob/master/LICENSE).
All libraries are loaded from jsDelivr at pinned versions and verified with the
`integrity` hashes in `index.html`. Update the hash together with the version.
