# Setup

About 20 minutes. The steps match the AP study app. Menu names in these services change now and then, so look for the closest one.

## 1. Supabase: create the tables

1. Open the `french_learning_app` project in the [Supabase dashboard](https://supabase.com/dashboard).
2. Go to **SQL Editor > New query**, paste all of `supabase/migrations/0001_init.sql`, and press **Run**.
3. Do the same with `supabase/migrations/0002_grammar.sql`, then `supabase/migrations/0003_events.sql`.
4. Check that **Table Editor** shows `review_log`, `word_flags`, `user_settings`, `grammar_log`, `event_log` and `speech_usage`.
5. From **Project Settings > API Keys**, copy the **Project URL** and the **Publishable key**. This app doesn't use the secret key.

## 2. Google sign-in

You can reuse the Google client you made for the AP app.

1. In [Google Cloud Console](https://console.cloud.google.com/), open **APIs & Services > Credentials** and your existing web client.
2. Under **Authorized redirect URIs**, add `https://<project id>.supabase.co/auth/v1/callback`, using the project id of `french_learning_app`. Keep the existing one.
3. In Supabase, open **Authentication > Sign In / Providers > Google**, turn it on, and paste the client ID and client secret.

If you can't see the old client secret any more, add a new secret to the same client. The AP app keeps working with its own.

## 3. Vercel

1. Go to [vercel.com/new](https://vercel.com/new) and import `french-leaning-app`.
2. Add these environment variables:

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL: `https://<project id>.supabase.co`. Not the dashboard address from your browser |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key |
   | `ALLOWED_EMAILS` | Your Gmail address. If this is empty, nobody can sign in |

3. Press **Deploy** and copy the app's address.

## 4. Tell Supabase the app's address

In **Authentication > URL Configuration**:

- **Site URL:** `https://<your app>.vercel.app`
- **Redirect URLs:** add `https://<your app>.vercel.app/auth/callback`

## 5. First use

1. Open the address on your laptop and sign in.
2. Do the same on your phone. Then add it to the Home Screen: **Share > Add to Home Screen** in Safari, or the menu in Chrome. On iPhone, open it from the Home Screen and sign in once more there.
3. Open the app once with a connection before relying on it offline.
4. In **Settings**, test the French voice. If none is found, add French in the device's text-to-speech or accessibility settings.

## 6. Pronunciation scores (optional)

Without this step you can still record yourself and compare by ear.

1. In the [Azure portal](https://portal.azure.com/), choose **Create a resource**, search for **Speech**, and create it.
   - **Pricing tier: Free F0.** Never S0, which charges. On F0, going over the limit gives an error instead of a bill.
   - **Region:** Canada Central, or another one near you that offers F0.
   - Use this resource only for this app, because the app counts its own usage.
2. Open the resource, then **Keys and Endpoint**. Copy **KEY 1** and the **Endpoint** (or just the region, such as `canadacentral`).
3. In Vercel, add two environment variables, then redeploy:

   | Name | Type | Value |
   |---|---|---|
   | `AZURE_SPEECH_KEY` | Secret | KEY 1 |
   | `AZURE_SPEECH_ENDPOINT` | Config | The endpoint or the region |

   Never put `NEXT_PUBLIC_` in front of the key.
4. In the app, open **Sounds** and choose **Test the scoring first**: 20 words, each said well and then wrong on purpose. The app then tells you whether the scores can be trusted.

The app stops at 15 minutes of recordings in any 24 hours and 4.5 hours in any 30 days. Azure's free allowance is reported as 5 hours a month: confirm that on its pricing page. The limits are in `0003_events.sql`.

Recordings go to Microsoft for scoring. The app keeps the scores and drops the recordings.

## Check that syncing works

1. On the phone, open the app, then turn on airplane mode.
2. Study one session. The Today screen says how many changes are waiting.
3. Turn airplane mode off and open the app again.
4. Open the app on the laptop. **Words > Learning** shows the same words.

## If something goes wrong

| What you see | Fix |
|---|---|
| A Supabase 404 page after pressing sign-in | `NEXT_PUBLIC_SUPABASE_URL` is wrong. Use `https://<project id>.supabase.co`, then redeploy |
| "provider is not enabled" | Turn on Google in Supabase (step 2) |
| Google says `redirect_uri_mismatch` | Add the callback address of this project to the Google client (step 2) |
| You land on `localhost` or another app | Set the Site URL and Redirect URLs in Supabase (step 4) |
| "Sign-in didn't finish" with a reason | Start again from the same address you deployed to (step 4), not a preview address |
| "can't sync yet" on the Today screen | Run the database scripts it names (step 1) |
| Scores say Azure didn't accept the key | Check both Azure values (step 6), then redeploy |
| "isn't on the app's allowed list" | Check `ALLOWED_EMAILS`, then redeploy |

Changes to environment variables take effect only after a redeploy: **Deployments > latest > Redeploy**.

## Changing the words

Words are in `src/data/words/batch-1.json`. Keep each `id` the same when you edit a word, because the learning history is linked to it.
