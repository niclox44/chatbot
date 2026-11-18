import { useEffect, useRef, useState } from 'react'
import { Play, Volume2 } from 'lucide-react'
import { requestApi } from '../lib/api'

export default function ProductVideo() {
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  const [muted, setMuted] = useState(true)
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const controller = new AbortController()
    requestApi<{ videoUrl: string }>('/api/public/config', { signal: controller.signal })
      .then(config => { if (!controller.signal.aborted) setUrl(config.videoUrl) })
      .catch(() => { /* The reserved video frame remains visible until configured. */ })
    return () => controller.abort()
  }, [])
  return <div className="product-video">
    {url && !failed ? <>
      <video ref={video} src={url} autoPlay muted={muted} playsInline controls preload="metadata" aria-label="Presentación de Setter" onError={() => setFailed(true)} />
      {muted && <button className="video-sound" onClick={() => { setMuted(false); if (video.current) { video.current.muted = false; void video.current.play().catch(() => undefined) } }}><Volume2 size={17} /> Activar sonido</button>}
    </> : <div className="product-video-placeholder" role="img" aria-label="Espacio reservado para el vídeo de presentación de Setter">
      <span className="video-placeholder-brand">setter<span>.</span></span>
      <span className="video-placeholder-play" aria-hidden="true"><Play size={30} fill="currentColor" /></span>
      <strong>Así funciona Setter</strong>
      <span>{failed ? 'El vídeo no está disponible en este momento' : 'Vídeo de presentación · Próximamente'}</span>
      <div className="video-placeholder-bottom"><span>DE MENSAJES A OPORTUNIDADES</span><span>01 / PRODUCTO</span></div>
    </div>}
  </div>
}
