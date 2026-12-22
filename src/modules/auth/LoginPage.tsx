import { CargaModulo } from '@/shared/ui/CargaModulo';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { signIn, useSession, estaBloqueado, estaInhabilitado, registrarFalloLogin, resetIntentosLogin } from './authStore';
import { isSupabaseConfigured } from '@/shared/lib/supabase';
import { isWebAuthnSupported, huellaHint, loginConHuella, ultimoEmailUsado, guardarUltimoEmailUsado, olvidarUltimoEmailUsado } from './webauthn.repository';

export function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [verClave, setVerClave] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Login con huella (WebAuthn): solo si el navegador lo soporta. Si este equipo
  // ya tiene una huella enrolada, prellenamos el correo y lo ofrecemos primero.
  const [huellaBusy, setHuellaBusy] = useState(false);
  const [cachedEmail, setCachedEmail] = useState<string | null>(null);
  const soportaHuella = isWebAuthnSupported();
  const hint = huellaHint();

  // Si ya hay sesión abierta, esta pantalla NO la cierra: manda al sistema.
  //
  // Hasta el 09/09/2026 aquí se hacía un `signOutLocal()` incondicional al montar,
  // con la idea de que «el usuario debe autenticarse siempre». Cerraba sesiones
  // vivas: bastaba recargar estando en el login, o tocar «Ingresar» en la portada
  // teniendo la sesión abierta, para tener que escribir la clave de nuevo.
  //
  // Y no protegía nada. Los tres caminos que traen a alguien al login —el botón
  // de cerrar sesión, el cambio de clave y la cuenta deshabilitada— ya llaman a
  // `signOut()` ANTES de navegar, así que la sesión está cerrada cuando esta
  // pantalla aparece. Entrar con otra cuenta tampoco lo necesita: al iniciar
  // sesión, la nueva reemplaza a la anterior. Y quien tiene sesión viva y abre
  // una ruta del sistema entra directo, sin pasar por aquí, así que la regla que
  // el comentario decía aplicar no se aplicaba igual.
  const { session, loading: cargandoSesion } = useSession();
  const didCleanRef = useRef(false);
  useEffect(() => {
    const last = ultimoEmailUsado();
    if (last) {
      setCachedEmail(last);
      setEmail(last);
    } else if (hint) {
      setEmail(hint);
    }
    if (didCleanRef.current) return;
    didCleanRef.current = true;
    // Si el admin deshabilitó la cuenta con la sesión abierta, PermissionsContext
    // cerró la sesión y dejó esta marca: mostramos el motivo al caer aquí.
    if (localStorage.getItem('cuenta_deshabilitada') === '1') {
      localStorage.removeItem('cuenta_deshabilitada');
      setError(INHABILITADO_MSG);
    }
  }, [hint]);

  async function handleHuella() {
    const correo = (email || cachedEmail || hint || '').trim();
    if (!correo) { setError('Escribe tu correo para entrar con huella.'); return; }
    if (!email && (cachedEmail || hint)) setEmail(cachedEmail || hint || '');
    setError(null);
    setHuellaBusy(true);
    try {
      try {
        if (await estaBloqueado(correo)) { setHuellaBusy(false); setError('Tu cuenta está bloqueada por 3 intentos fallidos. Pídele al administrador que la desbloquee.'); return; }
        if (await estaInhabilitado(correo)) { setHuellaBusy(false); setError(INHABILITADO_MSG); return; }
      } catch { /* si el chequeo falla, se continúa */ }
      await loginConHuella(correo);
      guardarUltimoEmailUsado(correo);
      try { await resetIntentosLogin(); } catch { /* best-effort */ }
      navigate('/app');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo entrar con huella.');
    } finally {
      setHuellaBusy(false);
    }
  }

  const BLOQUEADO_MSG = 'Tu cuenta está bloqueada por 3 intentos fallidos. Pídele al administrador que la desbloquee.';
  const INHABILITADO_MSG = 'Tu cuenta está deshabilitada. Contacta al administrador para que la reactive.';

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isSupabaseConfigured) {
      setError('Supabase no configurado. Crea .env.local con VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.');
      return;
    }
    const correo = email.trim();
    setSubmitting(true);
    setError(null);
    // 1) Si la cuenta ya está bloqueada o deshabilitada, ni se intenta el login.
    try {
      if (await estaBloqueado(correo)) { setSubmitting(false); setError(BLOQUEADO_MSG); return; }
      if (await estaInhabilitado(correo)) { setSubmitting(false); setError(INHABILITADO_MSG); return; }
    } catch { /* si el chequeo falla (red), se continúa con el login normal */ }
    // 2) Intento de login.
    const { error: authError } = await signIn(correo, password);
    if (authError) {
      // 3) Clave incorrecta → registrar el fallo y avisar cuántos intentos quedan.
      let msg = 'Correo o contraseña incorrectos.';
      try {
        const r = await registrarFalloLogin(correo);
        if (r.bloqueado) msg = BLOQUEADO_MSG;
        else msg = `Clave incorrecta. Te queda(n) ${r.restantes} intento(s) antes de que se bloquee la cuenta.`;
      } catch { /* si no se pudo registrar, se muestra el mensaje genérico */ }
      setSubmitting(false);
      setError(msg);
      return;
    }
    // 4) Login OK → reiniciar el contador de intentos. El cambio de clave obligatorio
    //    (tras un desbloqueo) lo fuerza PasswordChangeGate al entrar a /app.
    try { await resetIntentosLogin(); } catch { /* best-effort */ }
    guardarUltimoEmailUsado(correo);
    setSubmitting(false);
    navigate('/app');
  }

  // Con sesión viva no se muestra el formulario: se entra. La sesión se comparte
  // entre pestañas, así que ver el login en una pestaña mientras se trabaja en
  // otra es siempre un accidente, no una intención. Para cambiar de cuenta está
  // «Cerrar sesión» adentro del sistema.
  // Mientras se lee la sesión guardada no se decide nada: mostrar el formulario
  // en ese instante haría parpadear el login a quien ya está adentro.
  if (isSupabaseConfigured && cargandoSesion) return <CargaModulo tipo="tarjetas" etiqueta={"Cargando…"} />;
  if (session) return <Navigate to="/app" replace />;

  return (
    <div className="login-page">
      <aside className="login-aside">
        <div
          className="login-aside-content"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            flex: 1,
            gap: '1.5rem',
          }}
        >
          <div className="brand" style={{ flexDirection: 'column', alignItems: 'center', gap: '.75rem' }}>
            <img src="/LOGO.jpg" alt="GOLDEN TOUCH 1127 C.A." style={{ width: 72, height: 72 }} />
            <div className="brand-text" style={{ alignItems: 'center' }}>
              <strong>GOLDEN TOUCH 1127 C.A.</strong>
              <small>1127 C.A.</small>
            </div>
          </div>

          <p className="quote" style={{ maxWidth: 480 }}>
            Bienvenido al Sistema de Gestión de la Empresa.
          </p>
        </div>

        <div className="footnote">
          <span>© GOLDEN TOUCH 1127 C.A.</span>
          <span>v0.3.0</span>
        </div>
      </aside>

      <div className="login-form-wrap">
        <form className="login-form" onSubmit={handleSubmit}>
          <Link to="/" className="back-link">← Volver al inicio</Link>

          <h1>Iniciar sesión</h1>
          <p className="sub">Ingresa con tu cuenta corporativa GOLDEN TOUCH 1127 C.A.</p>

          {!isSupabaseConfigured && (
            <div className="badge warning" style={{ marginBottom: '1rem', display: 'block', padding: '.6rem .8rem' }}>
              Supabase aún no configurado · revisa .env.local
            </div>
          )}

          {cachedEmail && (
            <div style={{ marginBottom: '.75rem', display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '.78rem', color: 'var(--muted, #888)' }}>Último correo usado:</span>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '.35rem',
                  padding: '.2rem .55rem',
                  background: 'var(--bg-card, rgba(255,255,255,0.06))',
                  border: '1px solid var(--border)',
                  borderRadius: '999px',
                  fontSize: '.82rem',
                }}
              >
                <button
                  type="button"
                  onClick={() => setEmail(cachedEmail)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--accent, #f59e0b)',
                    cursor: 'pointer',
                    fontWeight: 600,
                    padding: 0,
                    fontSize: 'inherit',
                  }}
                  title="Usar este correo"
                >
                  {cachedEmail}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    olvidarUltimoEmailUsado();
                    setCachedEmail(null);
                  }}
                  title="Olvidar este correo"
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--muted, #888)',
                    cursor: 'pointer',
                    fontSize: '.75rem',
                    lineHeight: 1,
                    padding: '0 2px',
                  }}
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          <div className="form-row">
            <label htmlFor="email">Correo</label>
            <input
              id="email"
              type="email"
              className="input"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </div>

          <div className="form-row">
            <label htmlFor="password">Contraseña</label>
            <div style={{ position: 'relative' }}>
              <input
                id="password"
                type={verClave ? 'text' : 'password'}
                className="input"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                style={{ paddingRight: '2.6rem', width: '100%' }}
              />
              <button
                type="button"
                onClick={() => setVerClave((v) => !v)}
                title={verClave ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                aria-label={verClave ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                aria-pressed={verClave}
                style={{
                  position: 'absolute', top: 0, right: 0, height: '100%', width: '2.6rem',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: 'none', border: 'none', cursor: 'pointer', padding: 0,
                  fontSize: '1.05rem', color: 'var(--muted, #888)',
                }}
              >
                {verClave ? '🙈' : '👁️'}
              </button>
            </div>
          </div>

          {error && (
            <div className="badge danger" style={{ display: 'block', padding: '.6rem .8rem', marginBottom: '1rem' }}>
              {error}
            </div>
          )}

          <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={submitting || huellaBusy}>
            {submitting ? 'Ingresando…' : 'Ingresar'}
          </button>

          {soportaHuella && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '.6rem', margin: '.9rem 0', color: 'var(--muted, #888)', fontSize: '.78rem' }}>
                <span style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                o
                <span style={{ flex: 1, height: 1, background: 'var(--border)' }} />
              </div>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ width: '100%', justifyContent: 'center', gap: '.5rem' }}
                onClick={() => void handleHuella()}
                disabled={submitting || huellaBusy}
                title="Entrar con la huella registrada en este equipo"
              >
                🔒 {huellaBusy ? 'Verificando…' : 'Entrar con huella'}
              </button>
              <div className="login-help" style={{ marginTop: '.4rem' }}>
                {hint
                  ? <>Huella activa en este equipo para <strong>{hint}</strong>.</>
                  : <>Para usar huella, primero entra con tu clave y activala desde tu sesión.</>}
              </div>
            </>
          )}

          <div className="login-help">
            ¿Sin cuenta? Pídele al administrador que te dé acceso.
          </div>
        </form>
      </div>
    </div>
  );
}
