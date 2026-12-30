# Changelog

## v0.1.5

- Lock the Jobs parent folder from `VITE_JOBS_ROOT_ID` at build time. When that ID is set, the app uses it automatically and does not browse Drive, pick a root, or paste a folder link. Leave it blank only for the local fallback picker.
- Treat that parent as the folder that holds year folders named like `2026 Properties`. List those years newest first, including a new year folder with no rebuild. Show jobs from every year, grouped by year, with a year filter. Keep only job folders that contain `Photos`, newest-modified first. Phase picking still starts at that job’s `Photos` folder and keeps nested folders.
- Hide a finished job on this phone. Hidden jobs stay in Drive. Show hidden brings them back.
- Build browser tests into a separate folder so they do not overwrite the production `dist`.
- When a Jobs parent folder is set, check each upload target and Recent pick by walking Drive parents up to that root. Folders outside the root stay Failed with “This folder is outside your Jobs folders. Pick a job again.” and are never uploaded. Old Recent entries outside the root are dropped.
- Recheck those Drive parents fresh on every upload attempt and Retry. A folder moved outside the Jobs parent after a shot was queued cannot upload on a later Retry.
- Check Recents against the Jobs parent once at start or after sign-in, and again only when a Recent is picked. Queue updates and the idle timer no longer walk every Recent.
- Check a queued folder is inside the Jobs parent before listing it for file names. A trashed Jobs parent fails closed. Startup Recents share parent reads for that one walk. Rate-limit and server errors stop auto-retry after 8 tries and stay Failed until Retry is tapped.
- Add `npm run build:release`, which fails if `VITE_GOOGLE_CLIENT_ID` or `VITE_JOBS_ROOT_ID` is missing. Hosted builds must use that command.

## v0.1.4

- Correct the stuck-upload note: recovery is the reclaim sweep, the sessionStorage claim owner, and releasing this tab’s claim on pagehide. The cause of the extra reload seen in review is unknown. The same stall was reproduced on the production build, with no Vite dev reload.
- Stop retrying failed shots every few seconds. Temporary failures wait 5 seconds, then twice as long after each miss, up to about 5 minutes. The wait resets after a successful upload and when the phone comes back online. Permanent Drive errors (`storageQuotaExceeded`, `appNotAuthorizedToFile`, `insufficientFilePermissions`, `notFound`) stay Failed until Retry is tapped.
- Run the browser tests against the production preview build.
- If Checking Drive ends without finding the file and the shot is uploaded again, show “Possible duplicate, check Drive” and log that warning. The Checking Drive wait stays 5 minutes.

## v0.1.3

- Recover queued shots that stay stuck on Uploading after a tab dies or reloads. Expired claims go back to the queue on startup, when the app is shown, when the phone comes online, and on a timer. Closing a tab releases that tab’s claim. A reloaded tab keeps the same claim owner, so it can finish its own upload. The cause of the extra reload seen in review is unknown.
- If Drive already received the last chunk but the app closed before saving the file id, keep the shot in Checking Drive and keep looking it up by its client id for several minutes, including after the app is opened again. Upload again only after that wait, so a slow Drive search does not create a second file.

## v0.1.2

- Stop two open tabs from uploading the same queued shot twice, using a cross-tab lock and an IndexedDB claim on each file.
- Recover a finished upload when the resumable session expires and Drive search is slow, so a retry does not create a second file.
- Drop the `canAddChildren` pre-check. That flag is the signed-in user’s permission, not this app’s `drive.file` grant.
- Disable Upload while a batch is saving, and skip empty leftover batches.
- Show Drive error messages that match the reason, including quota and missing-folder cases.
- Keep refused shots after a reload, and Retry uploads each shot once.
- Warn when the camera fallback opens the iPhone Camera app, which can save to the camera roll.
- Say plainly that Google’s docs do not settle `drive.file` writes into a hand-made nested folder. James’s first real test will confirm it.

## v0.1.1

- Documented current Google Drive behavior: `drive.file` can create files in existing phase folders, `drive.metadata.readonly` lists the Jobs tree, and Google Picker grants only the picked item, not its children.
- Kept the same two Drive scopes. Full `drive` access is still unused.
- If Drive refuses a parent folder, the queue now shows a clear error instead of a vague upload failure.
- Added unit and browser tests for that permission failure.

## v0.1.0

- First build of Job Photo Cam, a phone-first installable web app for job-site photos and videos.
- In-page rear camera capture so media goes to Google Drive instead of the camera roll.
- Google sign-in with Drive access, a setup screen when the Client ID is missing, and a plain-English Google setup guide.
- Jobs folder setting, live job and nested phase picking, and recent picks.
- Optional batch notes stored in each file’s Drive description.
- Collision-safe file names, resumable uploads, an offline queue, retry, and a success screen with a Drive folder link.
