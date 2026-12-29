import { Link } from '@tanstack/react-router';

export function NotFound() {
  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '1rem',
        padding: '4rem 1.5rem',
        textAlign: 'center',
        background: 'var(--rc-bg)',
        color: 'var(--rc-ink)',
        fontFamily: 'var(--rc-sans)',
      }}
    >
      <p style={{ margin: 0, fontFamily: 'var(--rc-mono)', fontSize: '0.875rem', color: 'var(--rc-muted)' }}>404</p>
      <h1 style={{ margin: 0, fontSize: '1.875rem', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--rc-strong)' }}>
        Page not found
      </h1>
      <p style={{ margin: 0, maxWidth: '28rem', color: 'var(--rc-muted)', lineHeight: 1.6 }}>
        That frequency is off the dial. Return to the RadioCLI homepage or browse the documentation.
      </p>
      <div style={{ marginTop: '0.5rem', display: 'flex', gap: '1.25rem' }}>
        <Link to="/" style={{ color: 'var(--rc-link)', fontSize: '0.9rem', fontWeight: 550 }}>
          ← RadioCLI
        </Link>
        <Link to="/docs/$" params={{ _splat: '' }} style={{ color: 'var(--rc-link)', fontSize: '0.9rem', fontWeight: 550 }}>
          Documentation →
        </Link>
      </div>
    </main>
  );
}
