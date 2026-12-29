# Mot à mot

A French learning app for phone and laptop: vocabulary, grammar, listening, pronunciation and a level check, aimed at TEF/TCF.

## What it does

- **Short sessions** of 5, 10 or 20 words: reviews first, then up to 6 new words a day
- **Three exercises:** read a word, hear a word, and understand it in a sentence
- **Spaced repetition (FSRS)** at 90% target retention. Missed words come back in the same session
- **Grammar:** a diagnostic, then one topic a week in three steps (learn, practise, mix). Answers are typed on the laptop and chosen on the phone. Missed rules come back with new sentences
- **Listening:** 20 clips from A2 to B1, with questions first and the transcript after. Tap a word to add it to your vocabulary
- **Sounds:** 11 pairs of sounds that are easy to mix up, spelling, and fast speech. Record yourself, with optional scores from Azure Speech and a hard limit on usage
- **Level check** every 8 weeks: vocabulary, grammar, listening and reading
- **Works offline**, then syncs between devices
- **Level check:** 48 real and 16 invented words, to estimate vocabulary size

## How it's built

| Part | Uses |
|---|---|
| App | Next.js 16, Tailwind CSS 4, installable as a PWA |
| Scheduling | ts-fsrs |
| Sign-in and data | Supabase (Google sign-in, Postgres, row level security) |
| Hosting | Vercel |
| Sound | The French voice built into the phone or laptop |

Every answer is saved on the device first (IndexedDB) and added to an append-only log. Each word's schedule is worked out by replaying its log, so offline answers from two devices always combine to the same result.

```
src/data/        word lists, level-check words and grammar topics
src/lib/         scheduling, sessions, storage and sync (with tests)
src/screens/     one file for each part of the app
src/app/api/     the scoring server, which keeps the Azure key and the limit
public/sw.js     keeps the app available offline
supabase/        database script
e2e/             browser test with a stand-in for Supabase
```

Setup: [docs/SETUP.md](docs/SETUP.md)

## Commands

```bash
npm install
npm run dev        # needs .env.local, see .env.example
npm test
npm run typecheck
```

## Credits

Word frequency, gender and pronunciation in `src/data/` come from [Lexique 3.83](http://www.lexique.org) (New, Pallier, Brysbaert and Ferrand), with some pronunciations corrected. Lexique is licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and so is that data here. Meanings, examples, notes and all grammar content were written by Claude.
