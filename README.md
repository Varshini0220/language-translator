# Language Translator

A clean, responsive Language Translation web application built with vanilla **HTML**, **CSS**, and **JavaScript** (no frameworks or API keys required).

## Features

- **14 Supported Languages:** English, Telugu, Hindi, Tamil, Spanish, French, German, Japanese, Chinese (Simplified), Korean, Arabic, Portuguese, Italian, and Russian.
- **Instant Translation:** Translates single words and multi-sentence text using Google Translate's public `translate_a/single` (`client=gtx`) endpoint with automatic fallback to the MyMemory Translation API (`https://api.mymemory.translated.net/get`).
- **Script & Quality Checks:** Validates non-Latin target scripts (Telugu, Tamil, Hindi, Japanese, Chinese, Korean, Arabic, Russian) and deprioritizes noisy crowd-sourced entries during MyMemory fallback.
- **Language Swap:** One-click swap between source and target languages (and existing text).
- **Copy & Clear Controls:** Copy translated output to the clipboard or reset both panels with one click.
- **Keyboard Shortcut:** Press `Ctrl + Enter` (or `Cmd + Enter` on macOS) inside the input box to translate.
- **Graceful Error Handling:** Clear messages for empty input, identical source/target languages, character limits (2,000 chars primary / 500 chars fallback), timeouts, and network/API errors.
- **Responsive Design:** Side-by-side panels on desktop and stacked layout on mobile screens.

## Project Structure

```text
language-translator/
├── index.html   # Page structure and accessible controls
├── style.css    # Responsive layout and modern styling
├── script.js    # Translation API integration, validation, and UI handlers
└── README.md    # Project documentation
```

## How to Run Locally

Because this app uses only static HTML, CSS, and JavaScript, you can run it with any local static server (or deploy directly to GitHub Pages):

```bash
# Using Python
python -m http.server 8765
```

Then open `http://localhost:8765` in your browser.
