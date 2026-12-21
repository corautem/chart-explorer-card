# Translating

The card and its visual editor come in English, German, Dutch, French, Romanian, Italian, Spanish and Polish. Every language except English was produced automatically and has not been checked by a native speaker, so it may contain errors. Corrections are welcome, and so are new languages.

## Which language a card uses

A card follows the language of your Home Assistant profile. A regional variant falls back to its base language (`de-CH` uses German), and a language without a translation shows English. To set one card apart, choose a language under Language on the editor's Data tab, or set `language` in YAML; see [Options](options.md). The editor follows the same choice, and so do the month and day names on the chart. Numbers and the 12 or 24 hour clock stay as your profile has them.

## Reporting a wrong translation

Open a new issue and choose Translation correction. The form asks for the language, the text as it is now, where it shows and what it should say. That is enough; nobody needs to touch a file.

## Correcting a language file

Each language is one file in `src/lang/`, named by its code: `de.json`, `nl.json`, `fr.json`, `ro.json`, `it.json`, `es.json`, `pl.json`. `en.json` is the English source. A file has two parts, `card` for the text the card shows on a dashboard and `editor` for the visual editor, and each part is a list of keys with their text:

```json
"download_csv": "CSV of what is shown",
"past_h_one": "Past hour",
"past_h_other": "Past {n} hours",
"err_true_false": "{name} must be true or false."
```

- **Keys stay as they are.** Change only the text after the colon. To see what a key means, find the same key in `en.json`.
- **Words in braces are filled in by the card**, such as `{n}`, `{name}` or `{label}`. Keep each one, spelled the same; it may move to wherever the sentence needs it.
- **Keys ending in `_one`, `_few`, `_many` and `_other` are plural forms.** The card picks the form your language uses for the number: Polish has all four, Romanian has `_one`, `_few` and `_other`, German and Dutch have `_one` and `_other`. The `_one` form may leave `{n}` out.
- **Option names, entity IDs and examples stay in English** in the messages whose keys start with `err_`: `time_shift`, `sensor.outdoor_temperature` and `-8h` are what the reader types into YAML.
- **Use the words Home Assistant uses** in your language for entity, dashboard, card, history and statistics.

Send the change as a pull request. A check that runs with the tests compares every language with `en.json`: the same keys, the plural forms of the language, the same words in braces.

## Adding a language

Copy `en.json` to a file named by the new language's code, translate the texts, and add the code beside the others in `src/lang/card.ts` and `src/lang/editor.ts`. Then open a pull request, or attach the file to an issue.

## Seeing your changes

With Node.js installed, the test page shows the card and the editor in any language:

```sh
npx npm@10 install
npm run dev
```

Open the address it prints with `?lang=de` at the end (or `?editor=1&lang=de` for the editor). `npm run test:quick` runs the check of the language files. [Development](development.md) has the rest.
