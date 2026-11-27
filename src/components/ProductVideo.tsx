import { useEffect, useRef, useState } from 'react'
import { Play, Volume2 } from 'lucide-react'
import { requestApi } from '../lib/api'

export default function ProductVideo() {
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  const [muted, setMuted] = useState(true)
  const [reduceMotion, setReduceMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const video = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    requestApi<{ videoUrl: string }>('/api/public/config', { signal: controller.signal })
      .then(config => { if (!controller.signal.aborted) setUrl(config.videoUrl) })
      .catch(() => { /* The reserved video frame remains visible until configured. */ })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const syncPreference = (event: MediaQueryList | MediaQueryListEvent) => {
      setReduceMotion(event.matches)
      if (event.matches) video.current?.pause()
    }
    syncPreference(preference)
    preference.addEventListener('change', syncPreference)
    return () => preference.removeEventListener('change', syncPreference)
  }, [])

  return (
    <figure className="product-video" aria-labelledby="product-video-title">
      <div className="product-video__chrome">
        <span id="product-video-title">Demo de producto</span>
        <i>01:24</i>
      </div>
      <div className="product-video__stage">
        {url && !failed ? <>
          <video
            ref={video}
            src={url}
            autoPlay={!reduceMotion}
            muted={muted}
            playsInline
            controls
            width="1600"
            height="900"
            preload="metadata"
            aria-describedby="product-video-caption"
            onError={() => setFailed(true)}
          />
          {muted && !reduceMotion && <button className="video-sound" onClick={() => {
            setMuted(false)
            if (video.current) {
              video.current.muted = false
              void video.current.play().catch(() => undefined)
            }
          }}><Volume2 size={17} /> Activar sonido</button>}
        </> : <div className="product-video-placeholder" role="img" aria-label="Vista previa del vídeo de presentación de Setter">
          <span className="video-placeholder-brand">setter<span>.</span></span>
          <span className="video-placeholder-play" aria-hidden="true"><Play size={30} fill="currentColor" /></span>
          <strong>Así funciona Setter</strong>
          <span>{failed ? 'El vídeo no está disponible en este momento' : 'Presentación del producto · Próximamente'}</span>
          <div className="video-placeholder-bottom"><span>DE MENSAJES A OPORTUNIDADES</span><span>DEMO / PRODUCTO</span></div>
        </div>}
      </div>
      <figcaption id="product-video-caption">
        <span><i aria-hidden="true" /> Producto en acción</span>
        <span>Conversar · Cualificar · Reservar</span>
      </figcaption>
    </figure>
  )
}
