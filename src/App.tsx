import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getGoogleClientId } from "./config";
import { findPhotosFolder, getDriveItem, listFolders } from "./drive/driveApi";
import { getCachedToken, requestAccessToken, signOut } from "./drive/googleAuth";
import { parseDriveFolderId } from "./lib/folderLink";
import {
  getJobsRoot,
  getRecents,
  listBatches,
  listFiles,
  rememberRecent,
  saveBatchWithFiles,
  setJobsRoot,
} from "./lib/idb";
import { newId } from "./lib/ids";
import { jobSlug, phaseSlug } from "./lib/slug";
import { onQueueChange, processQueue, retryFailed, retryFile, startQueueListeners } from "./queue/uploader";
import type {
  CapturedMedia,
  DriveItem,
  JobsRoot,
  PhasePick,
  QueueBatch,
  QueueFile,
  RecentPick,
  Screen,
} from "./types";
import { CaptureScreen } from "./ui/CaptureScreen";
import { HelpScreen } from "./ui/HelpScreen";
import { HomeScreen } from "./ui/HomeScreen";
import { JobPicker } from "./ui/JobPicker";
import { PhasePicker } from "./ui/PhasePicker";
import { QueueScreen } from "./ui/QueueScreen";
import { ReviewScreen } from "./ui/ReviewScreen";
import { SettingsScreen } from "./ui/SettingsScreen";
import { SetupScreen } from "./ui/SetupScreen";
import { SignInScreen } from "./ui/SignInScreen";
import { SuccessScreen } from "./ui/SuccessScreen";

const MY_DRIVE: DriveItem = { id: "root", name: "My Drive", mimeType: "application/vnd.google-apps.folder" };

export default function App() {
  const clientId = getGoogleClientId();
  const [screen, setScreen] = useState<Screen>("home");
  const [help, setHelp] = useState(false);
  const [signedIn, setSignedIn] = useState(Boolean(getCachedToken()));
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string>();
  const [jobsRoot, setJobsRootState] = useState<JobsRoot>();
  const [recents, setRecents] = useState<RecentPick[]>([]);
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const [jobs, setJobs] = useState<DriveItem[]>([]);
  const [jobsBusy, setJobsBusy] = useState(false);
  const [jobsError, setJobsError] = useState<string>();
  const [browseStack, setBrowseStack] = useState<DriveItem[]>([MY_DRIVE]);
  const [browseFolders, setBrowseFolders] = useState<DriveItem[]>([]);
  const [browseBusy, setBrowseBusy] = useState(false);
  const [browseError, setBrowseError] = useState<string>();
  const [currentJob, setCurrentJob] = useState<DriveItem>();
  const [photosFolder, setPhotosFolder] = useState<DriveItem>();
  const [phaseStack, setPhaseStack] = useState<DriveItem[]>([]);
  const [phaseFolders, setPhaseFolders] = useState<DriveItem[]>([]);
  const [phaseBusy, setPhaseBusy] = useState(false);
  const [phaseError, setPhaseError] = useState<string>();
  const [pick, setPick] = useState<PhasePick>();
  const [captures, setCaptures] = useState<CapturedMedia[]>([]);
  const [note, setNote] = useState("");
  const [batches, setBatches] = useState<QueueBatch[]>([]);
  const [files, setFiles] = useState<QueueFile[]>([]);
  const [success, setSuccess] = useState<{ pick: PhasePick; count: number }>();
  const [savingBatch, setSavingBatch] = useState(false);
  const savingBatchRef = useRef(false);

  const refreshLocal = useCallback(async () => {
    const [root, recent, nextBatches, nextFiles] = await Promise.all([
      getJobsRoot(),
      getRecents(),
      listBatches(),
      listFiles(),
    ]);
    setJobsRootState(root);
    setRecents(recent);
    setBatches(nextBatches);
    setFiles(nextFiles);
  }, []);

  useEffect(() => {
    const stopQueue = startQueueListeners();
    const stopListen = onQueueChange(() => {
      void refreshLocal();
    });
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    void refreshLocal();
    return () => {
      stopQueue();
      stopListen();
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [refreshLocal]);

  const pendingCount = files.filter((file) => file.status !== "done").length;

  const destination = useMemo(() => {
    if (!pick) return "";
    return `${pick.jobName} / ${pick.folderPath}`;
  }, [pick]);

  async function handleSignIn() {
    setAuthBusy(true);
    setAuthError(undefined);
    try {
      await requestAccessToken("consent");
      setSignedIn(true);
      setScreen("home");
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Sign-in failed");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    setSignedIn(false);
    setScreen("signin");
  }

  async function loadJobs() {
    if (!jobsRoot) return;
    setJobsBusy(true);
    setJobsError(undefined);
    try {
      setJobs(await listFolders(jobsRoot.id));
    } catch (error) {
      setJobsError(error instanceof Error ? error.message : "Could not load jobs");
    } finally {
      setJobsBusy(false);
    }
  }

  async function openJob(job: DriveItem) {
    setCurrentJob(job);
    setPhaseBusy(true);
    setPhaseError(undefined);
    setScreen("phases");
    try {
      const photos = await findPhotosFolder(job.id);
      if (!photos) {
        setPhotosFolder(undefined);
        setPhaseStack([]);
        setPhaseFolders([]);
        setPhaseError(`No Photos folder found in ${job.name}. Create Photos in Drive first.`);
        return;
      }
      setPhotosFolder(photos);
      setPhaseStack([photos]);
      setPhaseFolders(await listFolders(photos.id));
    } catch (error) {
      setPhaseError(error instanceof Error ? error.message : "Could not open Photos");
    } finally {
      setPhaseBusy(false);
    }
  }

  async function openPhase(folder: DriveItem) {
    setPhaseBusy(true);
    setPhaseError(undefined);
    try {
      const nextStack = [...phaseStack, folder];
      setPhaseStack(nextStack);
      setPhaseFolders(await listFolders(folder.id));
    } catch (error) {
      setPhaseError(error instanceof Error ? error.message : "Could not open folder");
    } finally {
      setPhaseBusy(false);
    }
  }

  async function confirmPhase() {
    if (!currentJob || !photosFolder || phaseStack.length === 0) return;
    const folder = phaseStack[phaseStack.length - 1];
    const path = phaseStack.map((item) => item.name).join("/");
    const nextPick: PhasePick = {
      jobId: currentJob.id,
      jobName: currentJob.name,
      folderId: folder.id,
      folderName: folder.name,
      folderPath: path,
      photosFolderId: photosFolder.id,
    };
    setPick(nextPick);
    setCaptures([]);
    setNote("");
    await rememberRecent({ ...nextPick, usedAt: Date.now() });
    setRecents(await getRecents());
    setScreen("capture");
  }

  async function reuseRecent(recent: RecentPick) {
    setPick(recent);
    setCaptures([]);
    setNote("");
    await rememberRecent({ ...recent, usedAt: Date.now() });
    setScreen("capture");
  }

  async function browseTo(stack: DriveItem[]) {
    setBrowseBusy(true);
    setBrowseError(undefined);
    setBrowseStack(stack);
    try {
      const current = stack[stack.length - 1];
      setBrowseFolders(await listFolders(current.id));
    } catch (error) {
      setBrowseError(error instanceof Error ? error.message : "Could not browse Drive");
    } finally {
      setBrowseBusy(false);
    }
  }

  async function saveRoot(root: JobsRoot) {
    await setJobsRoot(root);
    setJobsRootState(root);
    setScreen("home");
  }

  async function pasteRoot(value: string) {
    const id = parseDriveFolderId(value);
    if (!id) {
      setBrowseError("That does not look like a Drive folder link.");
      return;
    }
    setBrowseBusy(true);
    setBrowseError(undefined);
    try {
      const item = await getDriveItem(id);
      await saveRoot({ id: item.id, name: item.name });
    } catch (error) {
      setBrowseError(error instanceof Error ? error.message : "Could not open that folder");
    } finally {
      setBrowseBusy(false);
    }
  }

  async function uploadBatch() {
    if (!pick || captures.length === 0 || savingBatchRef.current) return;
    savingBatchRef.current = true;
    setSavingBatch(true);
    const batchId = newId();
    const batch: QueueBatch = {
      id: batchId,
      createdAt: Date.now(),
      note: note.trim(),
      jobId: pick.jobId,
      jobName: pick.jobName,
      folderId: pick.folderId,
      folderName: pick.folderName,
      folderPath: pick.folderPath,
      jobSlug: jobSlug(pick.jobName),
      phaseSlug: phaseSlug(pick.folderPath),
      status: "queued",
    };
    const queueFiles: QueueFile[] = captures.map((item) => ({
      id: item.id,
      batchId,
      kind: item.kind,
      mimeType: item.mimeType,
      blob: item.blob,
      status: "queued",
      progress: 0,
    }));
    try {
      await saveBatchWithFiles(batch, queueFiles);
      setSuccess({ pick, count: captures.length });
      setScreen("queue");
      await refreshLocal();
      await processQueue();
      await refreshLocal();
      const latest = (await listFiles()).filter((file) => file.batchId === batchId);
      if (latest.length > 0 && latest.every((file) => file.status === "done")) {
        setScreen("success");
      }
    } finally {
      savingBatchRef.current = false;
      setSavingBatch(false);
    }
  }

  if (help) return <HelpScreen onBack={() => setHelp(false)} />;
  if (!clientId || screen === "setup") return <SetupScreen onOpenHelp={() => setHelp(true)} />;
  if (!signedIn || screen === "signin") {
    return <SignInScreen busy={authBusy} error={authError} onSignIn={() => void handleSignIn()} />;
  }

  if (screen === "settings") {
    const current = browseStack[browseStack.length - 1];
    return (
      <SettingsScreen
        jobsRoot={jobsRoot}
        folders={browseFolders}
        pathLabel={browseStack.map((item) => item.name).join(" / ")}
        busy={browseBusy}
        error={browseError}
        onBack={() => setScreen("home")}
        onBrowseRoot={() => void browseTo([MY_DRIVE])}
        onOpenFolder={(folder) => void browseTo([...browseStack, folder])}
        onUseCurrent={() => void saveRoot({ id: current.id === "root" ? "root" : current.id, name: current.name })}
        onPaste={(value) => void pasteRoot(value)}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  if (screen === "jobs") {
    return (
      <JobPicker
        jobs={jobs}
        busy={jobsBusy}
        error={jobsError}
        onBack={() => setScreen("home")}
        onPick={(job) => void openJob(job)}
      />
    );
  }

  if (screen === "phases") {
    return (
      <PhasePicker
        jobName={currentJob?.name ?? "Job"}
        pathLabel={phaseStack.map((item) => item.name).join(" / ") || "Photos"}
        folders={phaseFolders}
        busy={phaseBusy}
        error={phaseError}
        canUseCurrent={phaseStack.length > 0}
        onBack={() => {
          if (phaseStack.length > 1) {
            const next = phaseStack.slice(0, -1);
            setPhaseStack(next);
            void listFolders(next[next.length - 1].id).then(setPhaseFolders);
            return;
          }
          setScreen("jobs");
        }}
        onOpen={(folder) => void openPhase(folder)}
        onUseCurrent={() => void confirmPhase()}
      />
    );
  }

  if (screen === "capture" && pick) {
    return (
      <CaptureScreen
        destination={destination}
        items={captures}
        onAdd={(item) => setCaptures((current) => [...current, item])}
        onDone={() => setScreen("review")}
        onBack={() => setScreen("home")}
      />
    );
  }

  if (screen === "review" && pick) {
    return (
      <ReviewScreen
        destination={destination}
        items={captures}
        note={note}
        onNote={setNote}
        onBack={() => setScreen("capture")}
        onUpload={() => void uploadBatch()}
        busy={savingBatch}
      />
    );
  }

  if (screen === "queue") {
    return (
      <QueueScreen
        batches={batches}
        files={files}
        online={online}
        onBack={() => setScreen(success ? "success" : "home")}
        onRetryAll={() => void retryFailed().then(refreshLocal)}
        onRetryFile={(id) => void retryFile(id).then(refreshLocal)}
      />
    );
  }

  if (screen === "success" && success) {
    return (
      <SuccessScreen
        jobName={success.pick.jobName}
        folderPath={success.pick.folderPath}
        folderId={success.pick.folderId}
        fileCount={success.count}
        onHome={() => {
          setSuccess(undefined);
          setCaptures([]);
          setScreen("home");
        }}
        onQueue={() => setScreen("queue")}
      />
    );
  }

  return (
    <HomeScreen
      jobsRoot={jobsRoot}
      recents={recents}
      pendingCount={pendingCount}
      online={online}
      onPickRecent={(recent) => void reuseRecent(recent)}
      onChooseJob={() => {
        setScreen("jobs");
        void loadJobs();
      }}
      onOpenQueue={() => setScreen("queue")}
      onOpenSettings={() => setScreen("settings")}
    />
  );
}
