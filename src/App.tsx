import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Bot,
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  FileText,
  Instagram,
  LayoutDashboard,
  Link2,
  Menu,
  MessageCircle,
  MessageSquareText,
  MoreHorizontal,
  Pause,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  X,
  Zap,
} from 'lucide-react'
import './App.css'
import './styles/client.css'
import ProductVideo from './components/ProductVideo'
import './styles/booking.css'

type Conversation = {
  id: number
  name: string
  username: string
  avatar: string
  preview: string
  time: string
  unread: number
  stage: string
  mode: 'Auto' | 'Copiloto' | 'Manual'
}

const conversations: Conversation[] = [
  { id: 1, name: 'Lucía Martín', username: '@luciamartin', avatar: 'LM', preview: '¿Trabajáis también con tiendas online?', time: '10:42', unread: 2, stage: 'Cualificando', mode: 'Copiloto' },
  { id: 2, name: 'Marcos Vega', username: '@marcos.vg', avatar: 'MV', preview: 'Perfecto, el jueves me viene genial.', time: '09:18', unread: 0, stage: 'Cita propuesta', mode: 'Auto' },
  { id: 3, name: 'Carla Ruiz', username: '@carlaruiz', avatar: 'CR', preview: 'Quería saber cómo funciona exactamente.', time: 'Ayer', unread: 0, stage: 'Nuevo', mode: 'Manual' },
  { id: 4, name: 'Sergio León', username: '@sergio.leon', avatar: 'SL', preview: 'Nuestro equipo es de cinco personas.', time: 'Ayer', unread: 0, stage: 'Cualificado', mode: 'Auto' },
]

const processScenes = [
  {
    lead: 'Quiero conseguir más clientes, pero ahora mismo gestiono todos los mensajes yo sola.',
    reply: 'Entiendo. Para ver si podemos ayudarte, ¿cuántas conversaciones nuevas recibes aproximadamente cada semana?',
    followUp: 'Entre 30 y 40, sobre todo después de publicar.',
    need: 'Ahorrar tiempo',
    detail: '30–40 / semana',
    state: 'Buen encaje',
  },
  {
    lead: 'Vendemos formación online para profesionales y nuestro programa principal dura ocho semanas.',
    reply: 'Perfecto. ¿Qué tipo de profesional obtiene mejores resultados con vuestro programa?',
    followUp: 'Personas con experiencia que quieren empezar a captar clientes por su cuenta.',
    need: 'Definir el perfil',
    detail: 'Formación online',
    state: 'Contexto listo',
  },
  {
    lead: '¿Puedo ver cómo respondería antes de conectarlo a mi Instagram?',
    reply: 'Sí. Podemos simular varios perfiles de cliente y ajustar el tono antes de activar nada.',
    followUp: 'Genial, quiero probar una conversación sobre precios.',
    need: 'Validar el tono',
    detail: 'Simulación',
    state: 'En pruebas',
  },
  {
    lead: 'Un contacto está preguntando por una condición que no habíamos configurado.',
    reply: 'He pausado el envío y he marcado la conversación para que puedas revisarla.',
    followUp: 'Perfecto, respondo yo y después añadimos la regla.',
    need: 'Intervención',
    detail: 'Modo manual',
    state: 'Bajo control',
  },
]

const integrationItems = [
  { name: 'Instagram', icon: Instagram },
  { name: 'Calendario', icon: CalendarCheck },
  { name: 'Webhooks', icon: Link2 },
  { name: 'Mensajería', icon: MessageCircle },
  { name: 'CRM', icon: Users },
  { name: 'Automatización', icon: Zap },
]

function Brand({ light = false }: { light?: boolean }) {
  return (
    <button className={`brand ${light ? 'brand--light' : ''}`} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Ir al inicio">
      <span className="brand-mark" aria-hidden="true"><span /><span /></span>
      <span>setter</span>
      <i>.</i>
    </button>
  )
}

function PillButton({ children, variant = 'primary', onClick }: { children: React.ReactNode; variant?: 'primary' | 'secondary' | 'light'; onClick?: () => void }) {
  return (
    <button className={`pill-button pill-button--${variant}`} onClick={onClick}>
      <span>{children}</span>
    </button>
  )
}

function FlowIllustration({ type }: { type: 'respond' | 'qualify' | 'control' }) {
  if (type === 'respond') return (
    <div className="flow-visual flow-visual--respond">
      <div className="mini-source"><Instagram size={16} /> Instagram <span>ahora</span></div>
      <div className="flow-dots"><i /><i /><i /></div>
      <div className="mini-reply"><span className="mini-orb"><Sparkles size={14} /></span><span><small>Respuesta lista</small><strong>en segundos</strong></span><Check size={17} /></div>
    </div>
  )
  if (type === 'qualify') return (
    <div className="flow-visual flow-visual--qualify">
      <div className="score-ring"><span>84</span><small>encaje</small></div>
      <div className="criteria"><span><Check size={14} /> Tiene necesidad</span><span><Check size={14} /> Decide la compra</span><span><Check size={14} /> Quiere empezar pronto</span></div>
    </div>
  )
  return (
    <div className="flow-visual flow-visual--control">
      <div className="mode-row"><span><Bot size={16} /> Modo copiloto</span><div className="switch-on"><i /></div></div>
      <div className="suggestion-card"><Sparkles size={15} /><span><small>Sugerencia de Nora</small>Perfecto, ¿cuándo te vendría bien hablar?</span></div>
      <div className="approve-row"><button><X size={15} /></button><button><Check size={15} /> Aprobar</button></div>
    </div>
  )
}

export function Landing({ openBooking, openLogin, authenticated }: { openBooking: () => void; openLogin: () => void; authenticated: boolean }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [activeSolution, setActiveSolution] = useState(1)
  const [activeProcess, setActiveProcess] = useState(0)
  const landingRef = useRef<HTMLDivElement>(null)
  const heroRef = useRef<HTMLElement>(null)
  const navRef = useRef<HTMLElement>(null)
  const scene = processScenes[activeProcess]

  useEffect(() => {
    const root = landingRef.current
    const hero = heroRef.current
    const nav = navRef.current
    if (!root || !hero || !nav) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const revealItems = root.querySelectorAll<HTMLElement>(
      '.hero-copy > *, .hero-product, .section-heading, .solution-card, .process-copy > *, .process-demo, .integration-copy, .integration-marquee, .browser-frame, .customize-copy > *, .settings-mock, .control-grid article, .final-cta__inner > *',
    )

    root.classList.add('motion-ready')
    revealItems.forEach((element, index) => {
      element.classList.add('reveal-item')
      element.style.setProperty('--reveal-delay', `${(index % 3) * 90}ms`)
    })

    let observer: IntersectionObserver | undefined
    if (reducedMotion) {
      revealItems.forEach(element => element.classList.add('is-visible'))
    } else {
      observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible')
            observer?.unobserve(entry.target)
          }
        })
      }, { threshold: 0.14, rootMargin: '0px 0px -9% 0px' })
      revealItems.forEach(element => observer?.observe(element))
    }

    const updateScroll = () => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
      nav.style.setProperty('--scroll-progress', `${Math.min(100, (window.scrollY / maxScroll) * 100)}%`)
      setScrolled(window.scrollY > 90)
    }
    updateScroll()
    window.addEventListener('scroll', updateScroll, { passive: true })

    const onHeroPointer = (event: PointerEvent) => {
      const rect = hero.getBoundingClientRect()
      const x = (event.clientX - rect.left) / rect.width
      const y = (event.clientY - rect.top) / rect.height
      hero.style.setProperty('--pointer-x', `${x * 100}%`)
      hero.style.setProperty('--pointer-y', `${y * 100}%`)
    }

    const tiltCleanups: Array<() => void> = []
    if (!reducedMotion && window.matchMedia('(pointer: fine)').matches) {
      hero.addEventListener('pointermove', onHeroPointer)
      root.querySelectorAll<HTMLElement>('[data-tilt]').forEach(element => {
        const move = (event: PointerEvent) => {
          const rect = element.getBoundingClientRect()
          const x = (event.clientX - rect.left) / rect.width - 0.5
          const y = (event.clientY - rect.top) / rect.height - 0.5
          element.style.setProperty('--tilt-x', `${y * -4}deg`)
          element.style.setProperty('--tilt-y', `${x * 5}deg`)
          element.style.setProperty('--shine-x', `${(x + 0.5) * 100}%`)
          element.style.setProperty('--shine-y', `${(y + 0.5) * 100}%`)
        }
        const leave = () => {
          element.style.setProperty('--tilt-x', '0deg')
          element.style.setProperty('--tilt-y', '0deg')
        }
        element.addEventListener('pointermove', move)
        element.addEventListener('pointerleave', leave)
        tiltCleanups.push(() => {
          element.removeEventListener('pointermove', move)
          element.removeEventListener('pointerleave', leave)
        })
      })
    }

    return () => {
      observer?.disconnect()
      window.removeEventListener('scroll', updateScroll)
      hero.removeEventListener('pointermove', onHeroPointer)
      tiltCleanups.forEach(cleanup => cleanup())
    }
  }, [])

  return (
    <div className="landing" ref={landingRef}>
      <section className="hero" id="inicio" ref={heroRef}>
        <div className="hero-grid" />
        <header className={`marketing-nav ${scrolled ? 'is-scrolled' : ''}`} ref={navRef}>
          <Brand />
          <nav id="marketing-navigation" className={menuOpen ? 'marketing-nav__links is-open' : 'marketing-nav__links'} aria-label="Navegación principal">
            <a href="#como" onClick={() => setMenuOpen(false)}>Cómo funciona</a>
            <a href="#producto" onClick={() => setMenuOpen(false)}>Producto</a>
            <a href="#control" onClick={() => setMenuOpen(false)}>Control</a>
          </nav>
          <button className="nav-login" onClick={openLogin}>{authenticated ? 'Mi panel' : 'Iniciar sesión'}</button>
          <button className="nav-menu" onClick={() => setMenuOpen(!menuOpen)} aria-label={menuOpen ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={menuOpen} aria-controls="marketing-navigation">{menuOpen ? <X /> : <Menu />}</button>
        </header>

        <div className="hero-inner page-shell video-hero">
          <div className="hero-copy">
            <div className="eyebrow"><span><Instagram size={16} /></span> Tu setter de IA para Instagram</div>
            <h1>Convierte cada mensaje en una <em>oportunidad real.</em></h1>
            <p>Setter conversa, cualifica y prepara la siguiente llamada en Instagram, con tu criterio y siempre bajo tu control.</p>
            <div className="video-hero-actions">
              <PillButton variant="primary" onClick={openBooking}>Ver cómo encaja en mi negocio</PillButton>
              <button className="hero-demo-link" onClick={() => document.querySelector('.product-video')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>
                Ver demo <span aria-hidden="true">01:24</span>
              </button>
            </div>
            <ul className="hero-assurances" aria-label="Ventajas principales">
              <li><Check size={15} /> Prueba antes de activar</li>
              <li><Check size={15} /> Toma el control cuando quieras</li>
            </ul>
          </div>
          <ProductVideo />
        </div>
      </section>

      <main>
        <section className="solutions section" id="producto">
          <div className="page-shell">
            <div className="section-heading section-heading--row">
              <h2>Todo lo que necesitas<br /><span>para conversar mejor.</span></h2>
              <PillButton variant="secondary" onClick={openBooking}>Agendar una llamada</PillButton>
            </div>
            <div className="solution-grid">
              <article tabIndex={0} data-tilt className={`solution-card ${activeSolution === 0 ? 'solution-card--featured' : ''}`} onMouseEnter={() => setActiveSolution(0)} onFocus={() => setActiveSolution(0)}><FlowIllustration type="respond" /><div className="solution-card__copy"><span>01</span><h3>Responde con contexto</h3><p>El asistente utiliza la información de tu negocio y el historial del contacto para mantener una conversación coherente.</p></div></article>
              <article tabIndex={0} data-tilt className={`solution-card ${activeSolution === 1 ? 'solution-card--featured' : ''}`} onMouseEnter={() => setActiveSolution(1)} onFocus={() => setActiveSolution(1)}><FlowIllustration type="qualify" /><div className="solution-card__copy"><span>02</span><h3>Cualifica con tu criterio</h3><p>Define qué debe preguntar, qué señales importan y cuándo una persona está preparada para reservar.</p></div></article>
              <article tabIndex={0} data-tilt className={`solution-card ${activeSolution === 2 ? 'solution-card--featured' : ''}`} onMouseEnter={() => setActiveSolution(2)} onFocus={() => setActiveSolution(2)}><FlowIllustration type="control" /><div className="solution-card__copy"><span>03</span><h3>Conserva el control</h3><p>Revisa propuestas, edita respuestas o toma la conversación sin perder el contexto recopilado.</p></div></article>
            </div>
          </div>
        </section>

        <section className="process section" id="como">
          <div className="page-shell process-layout">
            <div className="process-copy">
              <span className="section-kicker">Cómo funciona</span>
              <h2>De un mensaje a una conversación que avanza.</h2>
              <p>Configura una vez el criterio de tu negocio y mejora el asistente con cada revisión.</p>
              <div className="process-steps">
                {[
                  ['01', 'Conecta tu cuenta', 'Centraliza las conversaciones que ya llegan a tu Instagram.'],
                  ['02', 'Explica qué vendes', 'Añade tu oferta, cliente ideal, preguntas y límites.'],
                  ['03', 'Prueba el asistente', 'Simula conversaciones antes de activar los cambios.'],
                  ['04', 'Supervisa y mejora', 'Revisa los chats y ajusta el comportamiento desde el panel.'],
                ].map(([number, title, text], index) => <button type="button" className={`process-step ${index === activeProcess ? 'is-active' : ''}`} onMouseEnter={() => setActiveProcess(index)} onFocus={() => setActiveProcess(index)} onClick={() => setActiveProcess(index)} key={number}><span>{number}</span><div><h3>{title}</h3><p>{text}</p></div></button>)}
              </div>
            </div>
            <div className="process-demo">
              <div className="process-demo__top"><span>Conversación en directo</span><span className="status-chip status-chip--green"><i /> IA activa</span></div>
              <div className="process-person"><span className="avatar avatar--coral">LM</span><div><strong>Lucía Martín</strong><small>@luciamartin</small></div><button><MoreHorizontal size={20} /></button></div>
              <div className="process-chat">
                <div className="bubble bubble--lead" key={`lead-${activeProcess}`}>{scene.lead}</div>
                <div className="bubble bubble--assistant" key={`reply-${activeProcess}`}>{scene.reply}</div>
                <div className="bubble bubble--lead" key={`follow-${activeProcess}`}>{scene.followUp}</div>
              </div>
              <div className="process-summary">
                <div className="summary-label"><Sparkles size={16} /> Resumen del asistente</div>
                <div className="summary-grid"><span><small>Necesidad</small><strong>{scene.need}</strong></span><span><small>Detalle</small><strong>{scene.detail}</strong></span><span><small>Estado</small><strong className="green-text">{scene.state}</strong></span></div>
              </div>
            </div>
          </div>
        </section>

        <section className="integration-band section" aria-label="Integraciones disponibles">
          <div className="page-shell integration-copy">
            <span className="section-kicker">Se conecta con tu proceso</span>
            <h2>Las herramientas que ya utilizas,<br /><span>en el mismo flujo.</span></h2>
          </div>
          <div className="integration-marquee">
            {[0, 1].map(row => <div className={`marquee-row ${row === 1 ? 'marquee-row--reverse' : ''}`} key={row}><div className="marquee-track">{[...integrationItems, ...integrationItems].map(({ name, icon: Icon }, index) => <div className="marquee-item" key={`${row}-${name}-${index}`}><Icon size={20} /><span>{name}</span></div>)}</div></div>)}
          </div>
        </section>

        <section className="panel-showcase section" id="control">
          <div className="page-shell">
            <div className="section-heading section-heading--center">
              <span className="section-kicker">Tu espacio de trabajo</span>
              <h2>Un panel. Todo bajo control.</h2>
              <p>Configura, supervisa y mejora el setter sin tocar automatizaciones.</p>
            </div>
            <div className="browser-frame" data-tilt>
              <div className="browser-bar"><span /><span /><span /><i>app.setter.local</i></div>
              <div className="browser-content">
                <aside className="mini-sidebar"><Brand light /><div><i className="active"><LayoutDashboard /></i><i><MessageCircle /></i><i><Users /></i><i><Bot /></i><i><BookOpen /></i></div></aside>
                <div className="mini-dashboard">
                  <div className="mini-dashboard__head"><span><small>Buenos días, Álex</small><strong>Tu setter está trabajando.</strong></span><span className="status-chip status-chip--green"><i /> Activo</span></div>
                  <div className="metric-grid"><div><MessageCircle /><span><small>Conversaciones</small><strong>28</strong></span><b>+6</b></div><div><Target /><span><small>Cualificados</small><strong>11</strong></span><b>39%</b></div><div><CalendarCheck /><span><small>Reservas</small><strong>5</strong></span><b>esta semana</b></div></div>
                  <div className="dashboard-table"><div className="dashboard-table__title"><strong>Conversaciones recientes</strong><span>Ver todas <ArrowRight /></span></div>{conversations.slice(0, 3).map(c => <div className="dashboard-row" key={c.id}><span className="avatar">{c.avatar}</span><span><strong>{c.name}</strong><small>{c.preview}</small></span><span className="status-chip">{c.stage}</span><small>{c.time}</small></div>)}</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="customize section">
          <div className="page-shell customize-layout">
            <div className="customize-copy"><span className="section-kicker">Hecho para tu negocio</span><h2>Haz que responda como tú responderías.</h2><p>Define el tono, las preguntas y los límites con controles claros. Cada cambio se puede probar antes de activarlo.</p><ul><li><CheckCircle2 /> Una pregunta cada vez</li><li><CheckCircle2 /> Información comercial aprobada</li><li><CheckCircle2 /> Derivación cuando hace falta</li></ul><PillButton variant="light" onClick={openBooking}>Hablar con el equipo</PillButton></div>
            <div className="settings-mock" data-tilt>
              <div className="settings-mock__head"><div><span className="assistant-avatar"><Sparkles size={17} /></span><span><small>Tu asistente</small><strong>Nora</strong></span></div><span className="saved"><Check size={14} /> Guardado</span></div>
              <div className="setting-block"><label>Tono de voz</label><div className="tone-pills"><span>Cercano</span><span className="active">Profesional</span><span>Directo</span></div></div>
              <div className="setting-block"><label>Objetivo principal</label><div className="fake-select"><Target size={17} /> Conseguir una reserva <ChevronDown size={17} /></div></div>
              <div className="setting-block"><label>Regla de conversación</label><div className="fake-textarea">Haz una sola pregunta por mensaje y entiende la necesidad antes de hablar del servicio.</div></div>
              <div className="settings-preview"><span><Sparkles size={14} /> Vista previa</span><p>¡Gracias por contármelo! Para entender mejor tu situación, ¿qué resultado te gustaría conseguir primero?</p></div>
            </div>
          </div>
        </section>

        <section className="control section">
          <div className="page-shell">
            <div className="section-heading section-heading--row"><h2>La IA ayuda.<br /><span>Tú decides.</span></h2><p>El sistema está diseñado para darte visibilidad y control en los momentos que importan.</p></div>
            <div className="control-grid"><article data-tilt><span><Pause /></span><h3>Pausa inmediata</h3><p>Detén el asistente en una conversación y responde personalmente.</p></article><article data-tilt><span><ShieldCheck /></span><h3>Límites claros</h3><p>Define qué puede decir y cuándo debe pedir ayuda.</p></article><article data-tilt><span><FileText /></span><h3>Contexto visible</h3><p>Consulta qué sabe del contacto y por qué propone el siguiente paso.</p></article></div>
          </div>
        </section>

        <section className="final-cta section">
          <div className="final-grid" />
          <div className="page-shell final-cta__inner"><div><span className="section-kicker section-kicker--light">Hablemos de tu negocio</span><h2>Empieza por una conversación.<br /><span>Mejora a partir de ahí.</span></h2></div><div><p>Cuéntanos cómo trabajas y descubre con nuestro equipo cómo encajaría Setter en tu negocio.</p><PillButton variant="primary" onClick={openBooking}>Agendar una llamada</PillButton></div></div>
        </section>
      </main>

      <footer className="footer"><div className="page-shell footer-grid"><div><Brand /><p>Convierte conversaciones de Instagram en oportunidades reales.</p></div><div><strong>Producto</strong><a href="#como">Cómo funciona</a><a href="#producto">Funciones</a><button onClick={openLogin}>Iniciar sesión</button></div><div><strong>Recursos</strong><a href="#control">Control y seguridad</a><a href="#inicio">Preguntas frecuentes</a></div><div><strong>Estado</strong><span className="footer-status"><i /> Prototipo frontend</span></div></div><div className="page-shell footer-bottom"><span>© 2026 Setter. Diseño de producto en desarrollo.</span><span>Privacidad · Aviso legal</span></div></footer>
    </div>
  )
}

export { default as AppDashboard } from './pages/client/ClientWorkspace'
