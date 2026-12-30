type Props = {
  onOpenHelp?: () => void;
};

export function SetupScreen({ onOpenHelp }: Props) {
  return (
    <main className="app" data-testid="setup-screen">
      <h1>Job Photo Cam</h1>
      <section className="card stack">
        <h2>Google Drive is not connected yet</h2>
        <p>
          This app needs a Google Client ID before it can sign in. Ask whoever is helping with setup
          to follow the steps in <strong>docs/google-setup.md</strong>, then put the Client ID in the
          app config as <code>VITE_GOOGLE_CLIENT_ID</code>.
        </p>
        <p className="muted">
          The Client ID is not a password. It only tells Google which app is asking to use Drive.
        </p>
        {onOpenHelp ? (
          <button type="button" onClick={onOpenHelp}>
            Show setup steps
          </button>
        ) : null}
      </section>
    </main>
  );
}
