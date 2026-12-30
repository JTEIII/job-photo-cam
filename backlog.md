# Backlog

## Done

1. PHOT-1 Capture photos and videos with the rear camera without saving to the camera roll.
2. PHOT-2 Google sign-in with Drive access, config-based Client ID, and a setup screen when it is missing.
3. PHOT-3 Pick a Jobs root folder, list jobs and nested phase folders live from Drive, and remember recent picks.
4. PHOT-4 Optional batch note stored in each uploaded file’s Drive description.
5. PHOT-5 Collision-safe file names that continue after the highest existing number.
6. PHOT-6 Resumable uploads, an IndexedDB offline queue, per-file status, retry, and idempotent retries.
7. PHOT-7 Success screen with the Drive folder name and a link.
8. PHOT-8 Unit tests, phone and desktop browser tests, lint, and CI workflow.
9. PHOT-13 Document the Drive scopes and the open question of writing into existing phase folders.
10. PHOT-14 Show a clear queue error when Drive refuses a parent folder, and cover that case with unit and browser tests.
11. PHOT-15 Stop two tabs from uploading the same queued shot twice with a cross-tab lock and an IndexedDB claim.
12. PHOT-16 Recover a finished upload after an expired session and slow Drive search, without creating a second file.
13. PHOT-17 Drop the `canAddChildren` pre-check and rely on Drive’s create error.
14. PHOT-18 Disable Upload while a batch is saving, and skip empty leftover batches.
15. PHOT-19 Show Drive error messages that match the reason, including quota and missing-folder cases.
16. PHOT-20 Keep refused shots after a reload, and Retry each shot once.
17. PHOT-21 Warn when the camera fallback opens the iPhone Camera app, which can save to the camera roll.
18. PHOT-22 Document that Google’s docs are ambiguous on `drive.file` writes into a hand-made nested folder, pending James’s first real test.
19. PHOT-24 Recover uploads stuck on Uploading after a tab reload or a dead claim, without waiting for Retry.
20. PHOT-25 Keep looking up a finished upload by client id for several minutes before sending the file again.
21. PHOT-26 Record that stuck-upload recovery is the reclaim sweep, sessionStorage claim owner, and pagehide release. The extra reload cause is unknown.
22. PHOT-27 Back off automatic retries of failed shots, and wait for Retry on permanent Drive errors.
23. PHOT-28 Run browser tests against the production preview build.
24. PHOT-29 Show “Possible duplicate, check Drive” if Checking Drive times out and the shot is uploaded again.

## Next

25. PHOT-9 Choose hosting and publish only after review.
26. PHOT-10 Try higher still-photo resolution on a real iPhone and keep the in-page camera if quality is acceptable.
27. PHOT-11 Keep a capture batch if Safari reloads the page before Upload is tapped.
28. PHOT-12 Show a Home Screen install hint the first time the app is opened in Safari.
29. PHOT-23 James’s first real upload into a hand-made nested folder such as `Jobs/_test/Photos/01 Planning`.
30. PHOT-30 Remaining risk: Drive search can still miss a finished file after the 5-minute Checking Drive window, so a later re-upload can create a second Drive file. The queue now warns when that happens. Add-only access means the app cannot delete the extra file.
