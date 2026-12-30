# Google setup for Job Photo Cam

This guide is for setting up Google Drive access. You do not need to write code. You will create a Google project, turn on Drive, allow only yourself to test, and copy one Client ID into the app.

Use your own Google account. Do not paste real folder IDs, client secrets, or email addresses into the project files.

## What you will end up with

A **Client ID** that looks like `1234567890-abc.apps.googleusercontent.com`. That value is not a password. The app reads it from `VITE_GOOGLE_CLIENT_ID`.

There is no client secret in this app. The whole app runs in the browser.

## 1. Create a Google Cloud project

1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Sign in with the Google account that owns the Jobs folders.
3. At the top, open the project picker and choose **New project**.
4. Name it something like `Job Photo Cam` and create it.
5. Make sure that new project is selected before you continue.

## 2. Turn on the Google Drive API

1. In the console search box, type **Google Drive API**.
2. Open **Google Drive API**.
3. Click **Enable**.

## 3. Set the consent screen to Testing

Google now keeps these settings under **Google Auth Platform**. If your screen looks a little different, look for **OAuth consent screen**, **Branding**, **Audience**, and **Data Access**.

1. Open **Google Auth Platform**. If it asks you to get started, do that.
2. App name: `Job Photo Cam`.
3. User support email: your own address.
4. Audience: **External**.
5. Contact email: your own address.
6. Finish the branding / consent setup and save.
7. Open **Audience**.
8. Leave publishing status as **Testing**. Do not publish the app.
9. Under **Test users**, add the same Google account you will use on the phone.

While the app is in Testing, only those test users can sign in. That is what you want for now.

## 4. Choose the Drive permissions

On **Data Access**, add these two scopes:

- `https://www.googleapis.com/auth/drive.file`
- `https://www.googleapis.com/auth/drive.metadata.readonly`

Why these two:

- The app must **list folders you already made** (Jobs, each street address, `Photos`, and the phase tree). `drive.file` cannot see those existing folders.
- The app must **upload new files**. `drive.metadata.readonly` can list names, but it cannot upload.
- Full Drive access (`drive`) would also let an app change or delete files. This app is not allowed to do that, so it does not ask for that permission.

`drive.metadata.readonly` is a restricted Google permission. That is fine while the project stays in Testing with you as the only test user.

### Uploading into folders you already made

Google’s pages do not clearly say whether `drive.file` can create a file inside a folder this app did not create and you did not pick. The scope text is “Create new Drive files, or modify existing files, that you open with an app…” ([Choose Google Drive API scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)). [`files.create`](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/create) accepts `drive.file`, and the [folder guide](https://developers.google.com/workspace/drive/api/guides/folder) sample uses that scope with a parent folder ID. None of those pages say where the parent folder came from.

This app still browses the Jobs tree with `drive.metadata.readonly` and uploads with `drive.file`. Your first real test will confirm whether that works for a hand-made nested folder.

1. In Google Drive, create `Jobs/_test/Photos/01 Planning` yourself. Do not create those folders with this app.
2. Sign in on the phone with only the two scopes above.
3. Upload one photo into `01 Planning`.
4. Open Drive and check that the photo is in that folder.

If Drive refuses the folder, the queue says this app could not add the file. The shot stays failed until you retry. Other files in the same batch may already have uploaded.

Google Picker can grant access to a folder you select ([Google Picker for web apps](https://developers.google.com/workspace/drive/picker/guides/web-picker)). Google does not document whether that grant covers subfolders. This app does not use Picker yet.

## 5. Create a Web OAuth client

1. Open **Clients** (or **Credentials** → **Create credentials** → **OAuth client ID**).
2. Application type: **Web application**.
3. Name: `Job Photo Cam web`.
4. **Authorized JavaScript origins**: add the exact site address, with **no path** after the domain.

Examples:

- Local testing: `http://localhost:5173`
- A future hosted site: `https://photos.example.com`
- A future GitHub Pages site: `https://example.github.io`  
  (use the domain only, even if the app later lives at `https://example.github.io/job-photo-cam/`)

5. You can leave **Authorized redirect URIs** empty. This app uses the browser token sign-in, not a server redirect.
6. Create the client and copy the **Client ID**.

Do not copy a client secret into this project. The app does not use one.

## 6. Put the Client ID in the app

For a local run, create a file named `.env` in the project folder:

```
VITE_GOOGLE_CLIENT_ID=paste-your-client-id-here
VITE_JOBS_ROOT_ID=paste-your-parent-folder-id-here
```

`VITE_JOBS_ROOT_ID` is the Drive folder ID of the **parent** folder that holds year folders such as `2026 Properties` and, next year, `2027 Properties`. Each job sits under its year, for example `2026 Properties/123 Example St/Photos`. Do not put a real folder ID in the project files. For a hosted build, set `VITE_JOBS_ROOT_ID` as a GitHub repo variable.

Restart the app after saving that file. If the Client ID is missing, Job Photo Cam shows a setup screen instead of Google sign-in. If the Jobs parent ID is set, the app uses that folder and does not browse Drive or ask you to paste a link. Leave `VITE_JOBS_ROOT_ID` blank only for local fallback picking.

When hosting is chosen later, the same Client ID and Jobs parent ID are baked in at build time. Hosted builds must use `npm run build:release`, which fails if either value is missing. Add that hosted address to Authorized JavaScript origins first. A new year folder under the parent shows up with no rebuild.

## 7. First sign-in on the phone

1. Open the app in Safari.
2. Tap **Sign in with Google**.
3. Choose the test-user account.
4. Allow the two Drive permissions.
5. If this build has no Jobs parent ID, open Settings and pick the parent folder that holds year folders such as `2026 Properties`.

If Google says the app is not verified, that is expected in Testing. Continue only if you are signed in as the test user you added.
