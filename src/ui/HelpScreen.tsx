type Props = {
  onBack: () => void;
};

export function HelpScreen({ onBack }: Props) {
  return (
    <main className="app help" data-testid="help-screen">
      <div className="topbar">
        <h1>Google setup</h1>
        <button type="button" className="ghost" onClick={onBack}>
          Back
        </button>
      </div>
      <section className="card">
        <ol>
          <li>Open Google Cloud Console and create a project named Job Photo Cam.</li>
          <li>Turn on the Google Drive API for that project.</li>
          <li>Set the consent screen to Testing and add your own Google account as a test user.</li>
          <li>
            Create a Web OAuth client. Add this site’s address as an authorized JavaScript origin,
            with no path after the domain.
          </li>
          <li>
            Copy the Client ID into <code>VITE_GOOGLE_CLIENT_ID</code> and rebuild or restart the app.
          </li>
        </ol>
        <p className="muted">The full plain-English guide is in docs/google-setup.md in the project.</p>
        <p className="muted">
          If the in-page camera cannot start, the fallback opens the iPhone Camera app, which can also save the shot to
          the camera roll.
        </p>
      </section>
    </main>
  );
}
