import { useEffect, useRef, useState } from 'react'
import styles from './ZoomableImage.module.css'

type Props = {
  src: string
  alt: string
  className?: string
}

export function ZoomableImage({ src, alt, className }: Props) {
  const [open, setOpen] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const close = () => setOpen(false)

  useEffect(() => {
    const dialog = dialogRef.current
    const trigger = triggerRef.current
    if (!open || !dialog) return
    const handleCancel = (event: Event) => {
      event.preventDefault()
      setOpen(false)
    }
    const handleClose = () => {
      if (!dialog.open) setOpen(false)
    }
    dialog.addEventListener('cancel', handleCancel)
    dialog.addEventListener('close', handleClose)
    dialog.showModal()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      dialog.removeEventListener('cancel', handleCancel)
      dialog.removeEventListener('close', handleClose)
      document.body.style.overflow = previousOverflow
      if (dialog.open) dialog.close()
      trigger?.focus()
    }
  }, [open])

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`${styles.trigger} ${className ?? ''}`}
        onClick={() => setOpen(true)}
        aria-label={`Ampliar imagen: ${alt}`}
      >
        <img className={styles.thumb} src={src} alt="" loading="lazy" />
        <span className={styles.hint} aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2">
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="M15.5 15.5 21 21M10.5 7.5v6M7.5 10.5h6" strokeLinecap="round" />
          </svg>
        </span>
      </button>
      {open ? (
        <dialog
          ref={dialogRef}
          className={styles.dialog}
          aria-label={alt}
          onClick={e => {
            if (e.target === e.currentTarget) close()
          }}
        >
          <img className={styles.full} src={src} alt={alt} />
          <button type="button" className={styles.close} onClick={close} aria-label="Cerrar">
            ×
          </button>
        </dialog>
      ) : null}
    </>
  )
}
