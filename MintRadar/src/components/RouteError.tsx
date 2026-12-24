import { useEffect } from 'react'
import { useRouteError } from 'react-router-dom'
import { isChunkLoadError, reloadOnChunkError } from '@/utils/chunkReload'
import './RouteError.css'

export default function RouteError() {
  const error = useRouteError()

  useEffect(() => {
    reloadOnChunkError(error)
  }, [error])

  return (
    <div className="route-error" role="alert">
      <div className="route-error-card">
        <h1 className="route-error-title">This page couldn&rsquo;t load.</h1>
        {/* Only a missing chunk means an update; anything else is an error on this page (audit run-6, finding 4). */}
        <p className="route-error-text">{isChunkLoadError(error) ? <>The app was probably updated.</> : <>Something on this page went wrong. The other pages still work.</>}</p>
        <button type="button" className="route-error-btn" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    </div>
  )
}
