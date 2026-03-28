# Time to Local (Chrome Extension)

This Chrome extension automatically converts UTC/GMT/ISO-Z timestamps shown on web pages into your local time.

## Features

- Auto mode: uses your system/browser local timezone.
- Manual mode: lets you choose any IANA timezone such as `Asia/Tokyo`.
- Optional locale override for display format (`ja-JP`, `en-GB`, etc.).
- Works on dynamic pages by observing DOM updates.

## Install (Developer mode)

1. Open Chrome and go to `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select this folder.

## How to use

1. Open any webpage containing UTC/GMT timestamps.
2. Click the extension icon.
3. Choose Auto or Manual mode.
4. Save settings.

The page timestamps should be converted automatically.

## Notes and limitations

- Conversion targets common UTC-like formats.
- Includes a dedicated fallback for 24timezones UTC pages (`/utc`) where the clock is rendered by script as split elements.
- Very custom date strings may not be converted.
- The extension only converts text nodes and skips inputs/editable fields.
