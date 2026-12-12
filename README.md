# Housemates

A shared-house app. Everyone sees **the chores they need to do today**. Chores rotate between housemates on their own. When someone buys something the house shares, like a bulk pack of toilet paper, the cost is **split** and everyone can see who owes whom.

Built with Expo SDK 58 (React Native, Expo Router) and Supabase (Postgres, live updates, anonymous sign-in).

## What's in it

| Screen | What it does |
|---|---|
| **Today** | Your chores for today: tap to tick one off. Also shows everyone else's chores for today (you can mark theirs done), your next 6 days, and a nudge if you owe money. |
| **Shared buys** | Add a buy (item, total, who paid, who it's split between). Shows balances, the fewest payments needed to settle up, and **Mark paid**. History lets you delete a buy or payment. |
| **House** | Housemates, chores (add or edit: every day, certain weekdays, or every N days; take turns or one person). |
| **Settings** | Invite code (share or copy), your name, a reminder on days you have chores, at a time you choose, house name, suggestions and bug reports, the privacy policy, and one button to leave the house and delete your account. |
| **Onboarding** | Start a house, or join with a 6-character code. When joining, you can pick a name someone already added for you. |

Each phone signs in anonymously the first time it opens the app, so nobody needs an email or password. Changes appear on every housemate's phone straight away.

## 1. Set up Supabase (about 5 minutes)

1. Create a free project at supabase.com.
2. **SQL Editor → New query**: paste all of `supabase/schema.sql` and click **Run**. This creates the tables, the security rules (a house can only see its own data) and the invite functions.
3. **Authentication → Sign In / Providers**: turn on **Allow anonymous sign-ins**. Before launch, also [turn on CAPTCHA](#captcha-before-launch).
4. **Project Settings → API Keys**: copy the project URL and the **publishable** key. Never put the secret key in the app.
5. In this folder:
   ```bash
   cp .env.example .env.local
   # then paste your URL and publishable key into .env.local
   ```

### CAPTCHA (before launch)

Stops bots from creating lots of accounts. People see it once, when the app first creates their account. Do these in order, or new people can't get in:

1. Create a free account at hcaptcha.com and copy the **site key** and the **secret key**.
2. Set `EXPO_PUBLIC_HCAPTCHA_SITE_KEY` to the site key in `.env.local` and in your Expo environment variables. The secret key never goes in the app.
3. Publish the new version and make sure new people are using it.
4. In Supabase, **Authentication → Attack Protection**: turn on CAPTCHA protection, choose **hCaptcha**, paste the **secret key** and save.

To turn it off, switch it off in Supabase first, then remove the site key.

## 2. Run it on your phone

```bash
npm install
npx expo start
```

Scan the QR code with **Expo Go** (iOS or Android). Everything in the app works in Expo Go, including the chore reminders. On Android, reminders can arrive a little late: the phone batches them to save battery. To try it with housemates, create a house on one phone and join with the code on another.

Checks:

```bash
npm test             # chore rotation and money-splitting tests
npm run test:db      # runs schema.sql in an in-memory Postgres: invite flow and access rules
npm run typecheck
npx expo lint
```

## 3. Publish to the App Store and Google Play

1. In `app.json`, change `ios.bundleIdentifier` and `android.package` from `com.yourname.housemates` to your own reverse-domain id. You can't change this after the first release.
2. You'll need an Apple Developer Program membership and a Google Play Console account. Both are paid.
3. Build and submit in the cloud. No Xcode or Android Studio needed:
   ```bash
   npx eas-cli@latest login
   npx eas-cli@latest build --platform all --profile production
   npx eas-cli@latest submit --platform ios
   npx eas-cli@latest submit --platform android
   ```
   EAS doesn't read `.env.local` during cloud builds. Add the two `EXPO_PUBLIC_…` values as environment variables in your Expo project (expo.dev → Project → Environment variables) before building.
4. Store listing needs: screenshots, a short description, and a **privacy policy URL** (https://housemates-privacy.expo.app, see [below](#updating-the-web-pages)). The app stores housemates' first names, chores, and amounts for shared buys, plus any feedback people send (with app version and phone type). It uses no tracking and no ads. If CAPTCHA is on, the policy should also mention hCaptcha, which handles device and network data to spot bots. Account deletion is built in (Settings → Leave house and delete account), which the App Store requires.

To test with friends before release, use `--profile preview` for an installable build, or TestFlight and Play internal testing.

### Updating the web pages

`PRIVACY.md` becomes https://housemates-privacy.expo.app and `SUPPORT.md` becomes https://housemates-privacy.expo.app/support. If what the app stores changes, edit `PRIVACY.md` and its date. Then publish both pages again (each publish replaces the whole site):

```bash
python3 docs/build-pages.py
mkdir -p dist/privacy-site && cp docs/privacy.html dist/privacy-site/index.html && cp docs/support.html dist/privacy-site/support.html
EXPO_NO_DOTENV=1 npx eas-cli@latest deploy --prod --export-dir dist/privacy-site
```

## How it works

- `src/lib/logic.ts`: plain functions with no app code. They work out which chore falls on which day, whose turn it is, even splits (leftover cents are spread out), balances, and settle-up.
- `src/lib/household.tsx`: loads the house from Supabase and listens for live changes. It holds every action (tick a chore, add a buy, and so on).
- `src/lib/reminders.ts`: schedules a local notification, at the time chosen in Settings (8 a.m. by default), for each of the next 7 days that has chores for you. These are rescheduled whenever chores change.
- `supabase/schema.sql`: tables, row-level security, and the `create_household`, `preview_household`, `join_household`, `release_member`, `remove_member`, `leave_household` and `delete_my_account` functions.

**Whose turn is it?** Each chore counts how many times it has come up since its start date. Turn number N goes to the Nth person in its list, cycling round. Removing someone just skips them.

**Reading feedback:** suggestions and bug reports from Settings are saved in the `feedback` table. Read them in Supabase under Table Editor. Nobody can read them from the app.

**Two people with the same name?** Each name can only be used once per house, so the second Alex becomes something like Alex K. Anyone can change their own name in Settings.

**Someone moved out?** Open House → that person → *Remove*. They come off every chore and new buys, and stay in Balances until they're settled up. Leaving the house yourself does the same, and also deletes your account.

**Reinstalled the app?** The phone gets a new anonymous account. Another housemate opens House → that person → *Free up name*. Then you can join again with the code and pick your name.

## Ideas for v2

- Push notification when someone adds a shared buy (needs a development build and a small Supabase Edge Function).
- Uneven splits (by amount or percentage) and recurring buys.
- Swap a chore with someone for one day; skip a day when you're away.
- Sign in with Apple or Google so you keep your account across phones.
- Overdue chores carried over to the next day.
