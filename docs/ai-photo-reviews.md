# AI photo reviews

The local importer and gallery manager can evaluate photos through a signed-in
Codex CLI. The public website continues to use static JSON; visitors do not run
Codex or need an AI account.

## Setup

1. Install a Codex CLI version supporting `exec --image`, `--output-schema`, and
   `--ignore-user-config`. Run `codex login` once using your ChatGPT account, then
   check `codex login status`.
2. Build the library/manager with `npm run build` in `tabi-gallery`.
3. In the consuming homepage, run `npm run tools:gallery -- --open`.
4. In **AI photo reviews**, set the executable (normally `codex`, with automatic
   discovery; an absolute executable or npm entry path also works), model,
   timeout, and critique prompt. Click
   **Check Codex login**, then **Save AI settings**. An empty model uses Codex's
   default model; specify a model to keep grading more consistent over time.

Automatic reviews are enabled by default. This uses the signed-in account's
available allowance and sends the imported JPEG to the online model. It does
not run an offline model. The manager searches PATH and common npm installation
directories. On Windows it also queries the installed Codex app, so a manager
started outside Codex can find the CLI even when its PATH lacks the app's
resources directory. Store app paths are discovered rather than pinned to a
version. **Check Codex login** displays the resolved executable path.

Windows npm `codex.cmd` shims are supported by launching the corresponding
`@openai/codex/bin/codex.js` entry with Node, without running a shell. An explicit
relative path is resolved from the manager's project directory before creating
the evaluation's temporary directory. An invalid explicit path reports an error
instead of silently selecting a different installation.

If the CLI cannot be found, enter its full executable path in **Codex executable**
or install the CLI, then check the login again. Restart the manager after changing
PATH or updating its code, and use **Retry failed tasks** to retry photos whose
evaluation failed before the fix; photos do not need to be imported again.

## Import and evaluate

The manager imports photos first, then queues only successfully added photo IDs.
Existing duplicates, failed imports, dry runs and imports without a config write
do not trigger reviews. Evaluation failures do not undo photo imports.

The manager shows queued/running/completed/failed tasks. Keep the local manager
running until tasks finish. It processes one photo at a time, retries a failed
evaluation once, and resumes queued/interrupted work on the next launch.
**Stop queued tasks** leaves the current evaluation running. Disable automatic
reviews separately if future imports should not create more tasks.

- **Review photo / Re-review photo**: evaluate a single photo.
- **Review missing / outdated**: skip results matching the image, prompt version
  and configured model; evaluate the rest of the selected gallery.
- **Re-review this gallery**: explicitly replace all results in that gallery.
- **Retry failed tasks**: queue the latest failed photos using current settings.

The command-line importer uses the same settings and waits for reviews to finish:

```shell
npm run tools:images -- --input ./raw --output ./public/assets/photos/trip --config ./public/data/galleries/trip.json
npm run tools:images -- --input ./raw --output ./public/assets/photos/trip --config ./public/data/galleries/trip.json --no-ai
npm run tools:review -- ./public/data/galleries/trip.json
npm run tools:review -- ./public/data/galleries/trip.json --force
npm run tools:review -- ./public/data/galleries/trip.json --retry-failed
```

Settings and tasks live in the consuming project's ignored `.tabi-gallery/`
directory. Settings are shared by the manager and CLI. For a config outside a
`public/` directory, the CLI uses its current working directory as project root.
Both processes share filesystem locks so the same project evaluates one photo
at a time. CLI review failures produce a nonzero exit status after importing;
fix the login/connection and retry evaluation instead of reimporting photos.

## Data and consistency

An optional `photo.aiReview` contains `score` (0–100), `comments`, `provider`,
`model`, `evaluatedAt`, `imageHash`, `promptHash`, and schema `version`.
Only this result is published with gallery JSON. Full prompts and task errors
stay in local task/settings files. Existing JSON without reviews remains valid.

Each new evaluation produces one score and the same critique in Simplified
Chinese (`zh-CN`), English (`en`) and Japanese (`ja`) in a single Codex call:

```json
{
  "score": 82,
  "comments": {
    "zh-CN": "主体清晰，光线柔和；背景略显杂乱。",
    "en": "The subject is clear and the light is soft; the background is slightly busy.",
    "ja": "被写体が明確で光が柔らかい一方、背景は少し雑然としています。"
  }
}
```

All three comments must be nonempty and at most 6000 characters each. Missing or
invalid translations fail the task without replacing the previous result. The
manager shows the three versions together inside the review disclosure.
Legacy `comment: string` results and partial translation maps remain readable;
**Review missing / outdated** regenerates them with all three translations.
Version 2 and the language set participate in the cache fingerprint. Queued
version 1 tasks are upgraded to the trilingual contract when resumed.

The user's prompt controls focus and taste; the required three languages, fixed
output contract and common score scale remain part of the application prompt.
An existing prompt requesting a single language still produces all three.
The executable
receives arguments without a shell, and prompts go through stdin. Codex runs in
a temporary directory with a read-only sandbox and without project/user config;
the manager validates the result and writes JSON itself.

Gallery writes are serialized. Metadata saves preserve the newest stored review
instead of trusting the editor's snapshot. Changing the image source or source
hash clears the old review. A task checks the actual JPEG hash before and after
evaluation, discarding results if the photo changes or disappears. Changing a
prompt does not erase published results; use missing/outdated review to replace
them. Keep the previous result visible until the replacement succeeds.

AI scores are subjective and can vary on repeated runs. Changing the model or
grading preferences can affect comparability; re-review a gallery when applying
a new standard. The model field records the configured model (`default` when
unspecified), rather than claiming to identify an unreported server model.

## Website behavior

The homepage offers **默认**, **评分**, random and date ordering:

- **默认** sorts by score with a small per-photo random adjustment of up to ±2
  points. Nearby scores can trade places, but score differences greater than
  four points preserve their order. Unrated photos use a neutral score of 60.
- **评分** sorts strictly from highest to lowest score. Equal scores use a stable
  photo-ID tie-break, and unrated photos always appear last. This mode ignores
  the random seed and has no **换一组** control.

Each photo appears once. A per-tab session seed keeps the default/random order
stable through filters and navigation; **换一组** generates a new arrangement.
The former **评分优先** selection is restored as **默认** for existing sessions.

The masonry uses a measured grid instead of CSS columns so early-ranked photos
appear across the first row. The detail page's **AI 评价** disclosure starts
closed, with both the score and comment inside. Missing reviews hide the section.

The review text and its heading follow `PhotoDetail`'s optional `locale` prop, or
the document's `<html lang>` when the prop is omitted. Changes to `html.lang`
update the review without reloading or calling Codex. Regional variants such
as `en-US` and `ja-JP` map to their supported language. On incomplete legacy
data, fallback order is the requested translation, original `comment`, Chinese,
English, then Japanese. The complete translation map stays in loaded photo
data so switching languages never discards other versions or changes the score.

For a future site-wide i18n context, pass its active locale directly:

```tsx
<PhotoDetail photo={photo} locale={locale} />
```

This prepares photo-review content for site-wide i18n; other site text and the
site's language picker are maintained separately by the consumer.

Commit the changed gallery JSON and publish using the existing GitHub Pages
workflow after evaluation. AI work is never run by the public site or its build.
