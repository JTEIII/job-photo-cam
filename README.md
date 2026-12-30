# Job Photo Cam

Job Photo Cam is a phone-first web app for taking job-site photos and videos and sending them straight into the right Google Drive folder. It is meant to be added to an iPhone Home Screen. The goal is simple: job photos never land in the camera roll, so there is nothing to clean up later.

This build is version **0.1.5**. The web app is not published.

## What it does

1. Sign in with Google in the browser.
2. Use the parent folder set in `VITE_JOBS_ROOT_ID`. That folder holds year folders such as `2026 Properties`. A new year folder appears on its own, with no rebuild.
3. Choose a job from those year folders. Only job folders with a `Photos` subfolder are listed, newest year first. Then pick a phase folder under `Photos`, including nested folders such as `Photos/10 Framing/Drywall`.
4. Take several photos or videos with the rear camera.
5. Optionally add a note for the batch.
6. Upload into that Drive folder. If there is no signal, the batch stays on the phone and uploads when the app is open and back online.

Recent job and phase picks are saved for one-tap reuse.

## What it reads

- The Google Client ID from `VITE_GOOGLE_CLIENT_ID`.
- The parent Jobs folder ID from `VITE_JOBS_ROOT_ID`.
- Folder names and file names in Drive, so it can list year folders, jobs, and phases and pick the next file number.
- The camera, only while you are on the capture screen.

## What it changes

- It **adds files** to the phase folder you picked.
- Each file is named like `123_example_st_framing_drywall_02.jpg`. The number continues after the highest existing number in that folder.
- If you typed a note, that note is stored in each uploaded file’s Drive **description**, so another tool can read it later.
- It remembers the Jobs parent folder, hidden jobs, recent picks, and any not-yet-uploaded batch **on this phone only**.

## What it never does

- The in-page camera never saves captures to the iPhone camera roll. If that camera cannot start, the fallback opens the iPhone Camera app, which can also save the shot to the camera roll.
- It never creates top-level job folders.
- It never moves, renames, or deletes anything in Drive.
- It has no server and no custom password. Google sign-in is the only login.
- It does not send photos anywhere except Google Drive.

## Camera approach

The app uses the browser camera (`getUserMedia`) plus in-page photo capture and `MediaRecorder` for video.

| Approach | Camera experience | Camera roll |
| --- | --- | --- |
| In-page camera (`getUserMedia` + photo capture / `MediaRecorder`) | Stay in the app, take several shots in one batch, switch between photo and video | Media stays in the page and the upload queue. It is not written to Photos. |
| File input with `capture` | Opens the iPhone camera UI. On iPhone, those shots usually do **not** go to the camera roll, but you leave the app for each shot and batch capture is clumsy. On Android, the same control often **does** save to the gallery. | Not reliable as the only method if the app is ever used off iPhone. |

The in-page camera is the default because it keeps a multi-shot batch inside the app and never hands a file to Photos. The tradeoff is picture quality: the browser camera does not use the full iPhone Camera app pipeline (HDR, full sensor processing, and so on). If the in-page camera cannot start, the capture screen offers the iPhone camera as a fallback and shows a one-line warning that this can save the shot to the camera roll.

## Drive access

The app asks for two Google Drive permissions:

- `drive.file` — create and upload files.
- `drive.metadata.readonly` — list existing job and phase folders and read file names so numbering does not collide.

`drive.file` alone cannot list folders the app did not create. Full `drive` access would also allow moving, renaming, and deleting, which this app must never do. The pair above is the narrowest combination that can list the existing Jobs tree and add files.

### Can this app upload into existing phase folders?

Google’s own pages are ambiguous. They do not clearly say whether `drive.file` can create a file inside a folder the app did not create and the user did not pick.

- [Drive API scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth): `drive.file` is “Create new Drive files, or modify existing files, that you open with an app or that the user shares with an app while using the Google Picker API or the app's file picker.” The “that you open…” clause may apply only to modifying existing files, or to creating as well. The page does not say.
- [`files.create`](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/create) accepts `drive.file`. It does not say whether the parent folder must already be one the app can access.
- [Create and populate folders](https://developers.google.com/workspace/drive/api/guides/folder) says to put the folder ID in `parents`, and the sample uses `DriveScopes.DRIVE_FILE`. It does not say where that folder came from.
- [`403 appNotAuthorizedToFile`](https://developers.google.com/workspace/drive/api/guides/handle-errors) means the app is not on that file’s ACL. It does not say whether adding a new child counts as access to the parent.

This app still uses `drive.file` plus `drive.metadata.readonly`. Listing existing Jobs, `Photos`, and nested phase folders uses `drive.metadata.readonly` ([`files.list` scopes](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/list)). Full `drive` is unused.

James’s first real phone test will settle the create question. Make a throwaway folder in Drive by hand, for example `Jobs/_test/Photos/01 Planning`, sign in with only the two scopes, and upload one photo into `01 Planning`. Then check Drive itself, not just the success screen.

- If the photo is in `01 Planning`, `drive.file` can add files to existing nested folders the app did not create.
- If the queue shows that Drive would not let this app add the file, and the shot stays Failed, `drive.file` cannot write there. The failed shot is kept.

### Why Google Picker is not the current design

Google Picker can grant `drive.file` access to the item the user selects ([web Picker](https://developers.google.com/workspace/drive/picker/guides/web-picker); [`setSelectFolderEnabled`](https://developers.google.com/workspace/drive/picker/reference/picker.docsview.setselectfolderenabled)). Google’s 2013 note says a Picker folder choice lets an app with only `drive.file` write into that location ([Selecting upload destinations](https://gsuite-developers.googleblog.com/2013/08/selecting-upload-destinations-with.html)). Whether a folder grant reaches subfolders is not stated on a Google page. User reports on [Issue 36760598](https://issuetracker.google.com/issues/36760598) say a picked folder does not include its children.

Picking only the Jobs root may therefore fail to cover nested phase folders. Picking every job and phase folder on a job site would be slower than the current browse-and-upload flow, and Picker would also need an API key and the Picker API.

If Drive refuses a parent folder, that file stays on the queue with a clear error. Other files in the same batch may already have uploaded.

## Setup

1. Follow [docs/google-setup.md](docs/google-setup.md) to create a Google Cloud project and a Web OAuth client.
2. Copy `.env.example` to `.env` and set `VITE_GOOGLE_CLIENT_ID` to that client ID. Set `VITE_JOBS_ROOT_ID` to the parent folder ID that holds year folders such as `2026 Properties`. Leave the Jobs folder ID blank only for local fallback picking.
3. Install and run:

```bash
npm install
npm run dev
```

4. Open the app in Safari on the iPhone and sign in. If `VITE_JOBS_ROOT_ID` is set, the app uses that parent folder and does not browse Drive.
5. To keep it on the Home Screen: Share → Add to Home Screen.

If the Client ID is missing, the app shows a setup screen instead of a broken sign-in button.

### Hosting under a subpath

Set `VITE_BASE` when you build, for example `VITE_BASE=/job-photo-cam/`. Hosted builds must use `npm run build:release`. That command fails if `VITE_GOOGLE_CLIENT_ID` or `VITE_JOBS_ROOT_ID` is missing. Plain `npm run build` stays available for local work and browser tests. Do not publish until hosting is chosen and approved. Hosted builds should read the Client ID and Jobs parent ID from GitHub repo variables, never from committed files.

## iPhone limits

- iPhone Safari cannot upload in the background. Keep the app open, or open it again, for queued files to finish.
- Google access lasts about an hour. If an upload says sign-in expired, tap Sign in again and retry.
- Poor signal is expected. Failed files stay in the queue with a Retry button. A retry looks up the file’s own ID first, so it does not create a duplicate.
- Temporary upload failures wait, then try again with a longer gap each time. Permanent Drive errors, such as a full Drive or a folder this app cannot write to, stay Failed until you tap Retry.
- If a tab closes or reloads during upload, the shot returns to the queue on its own. If Drive may already have the file, the queue shows Checking Drive and keeps looking it up before sending it again. If that wait ends and the file is still not found, the shot is uploaded again and the queue shows Possible duplicate, check Drive.
- Hide a finished job on this phone with Hide, or with a long-press. Show hidden brings it back. Drive is unchanged. If that job still has uploads waiting, the app asks before hiding it.
- When a Jobs parent folder is set, uploads and Recent picks must stay inside that folder. A shot aimed outside it stays Failed and is not uploaded.

## Tests

```bash
npm run lint
npm test
npx playwright install
npm run test:e2e
npm run build
npm run build:release
```

Unit tests and browser tests mock Google. They do not use a real Google account or real Drive data.
