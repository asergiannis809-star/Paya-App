# Paya

Track every subscription and bill, and never miss a renewal.

An Expo (SDK 58) app with Expo Router, Firebase Authentication and Cloud Firestore.

## Features

- **Home**: this month's total compared with last month, upcoming payments, and spend by category
- **Subscriptions**: search, filter by category, sort by date or price, add, edit and delete
- **Calendar**: month view with every payment date
- **Settings**: default currency, language (English / Ελληνικά), renewal reminders, dark mode, CSV export
- **Reminders**: local notifications before each renewal (Android and iOS)

## Getting started

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and fill in the Firebase values
   (Firebase console → Project settings → Your apps → Web app).

3. Start the dev server and open the app in Expo Go (scan the QR code), or press `w` for web:

   ```bash
   npx expo start
   ```

## Ask Paya (AI assistant)

Ask Paya (the yellow card on Home) answers questions about the user's subscriptions, spending and
budget. It runs in a Firebase Cloud Function (`functions/`), which holds the AI key and calls
Claude (Anthropic). For now it can only read data; it can't change anything.

One-time setup:

1. Switch the Firebase project to the **Blaze** (pay-as-you-go) plan; Cloud Functions need it.
2. Create an Anthropic Console account at https://platform.claude.com, add credits, set a
   monthly spend limit, and create an API key.
3. Install the Firebase CLI and sign in: `npm install -g firebase-tools`, then `firebase login`.
4. Store the key as a secret (paste it when asked; it never goes in the code or the repo):

   ```bash
   firebase functions:secrets:set ANTHROPIC_API_KEY
   ```

5. Install and deploy the function and the Firestore rules:

   ```bash
   cd functions && npm install && cd ..
   firebase deploy --only functions,firestore:rules
   ```

Settings (model, daily message limit, chat length) are at the top of `functions/index.js`; the
assistant's instructions and tools are in `functions/assistant/prompt.js`. Logs, including token
usage per message: `firebase functions:log --only askPaya`.

## Project structure

| Folder | Contents |
| --- | --- |
| `app/` | Screens and navigation (Expo Router) |
| `components/` | Shared UI components |
| `context/` | Auth, theme and language providers |
| `hooks/` | Data hooks (subscriptions, settings, reminders) |
| `i18n/` | English and Greek translations |
| `utils/` | Date maths, formatting, CSV export, reminder scheduling |
| `constants/` | Light and dark colour palettes |
| `functions/` | Firebase Cloud Functions (Ask Paya) |
