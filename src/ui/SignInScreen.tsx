type Props = {
  busy: boolean;
  error?: string;
  onSignIn: () => void;
};

export function SignInScreen({ busy, error, onSignIn }: Props) {
  return (
    <main className="app" data-testid="signin-screen">
      <h1>Job Photo Cam</h1>
      <section className="card stack">
        <p>Sign in with Google so photos and videos go straight into your job folders on Drive.</p>
        <p className="muted">Nothing is saved to this phone’s camera roll.</p>
        {error ? <div className="banner offline">{error}</div> : null}
        <button type="button" data-testid="signin-button" onClick={onSignIn} disabled={busy}>
          {busy ? "Opening Google…" : "Sign in with Google"}
        </button>
      </section>
    </main>
  );
}
