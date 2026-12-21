import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { cx, focusRing } from './cx'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export interface DialogProps {
  open: boolean
  onClose: () => void
  /** Judul wajib; menjadi nama aksesibel dialog (`aria-labelledby`). */
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  /** Area aksi di bawah konten (tombol simpan/batal). */
  footer?: ReactNode
  /** `sheet` menempel di bawah layar (mobile), `dialog` di tengah. */
  variant?: 'dialog' | 'sheet'
  role?: 'dialog' | 'alertdialog'
  /**
   * Bila `false`, Escape, ketukan latar, dan tombol tutup tidak menutup
   * dialog (mis. selama aksi berjalan). Default `true`.
   */
  dismissible?: boolean
}

/**
 * Dialog modal tanpa `<dialog>` native (jsdom belum mendukung `showModal`).
 *
 * Fokus awal: elemen ber-`autoFocus` di dalam dialog, lalu kontrol pertama di
 * konten, lalu panel. Tab/Shift+Tab berputar di dalam dialog, Escape menutup,
 * dan fokus kembali ke elemen pemicu saat dialog ditutup.
 */
export function Dialog(props: DialogProps) {
  if (!props.open) return null

  return createPortal(<DialogPanel {...props} />, document.body)
}

export function Sheet(props: Omit<DialogProps, 'variant'>) {
  return <Dialog {...props} variant="sheet" />
}

function DialogPanel({
  onClose,
  title,
  description,
  children,
  footer,
  variant = 'dialog',
  role = 'dialog',
  dismissible = true,
}: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const descriptionId = useId()
  // Dibaca saat render pertama, sebelum React menjalankan `autoFocus` di
  // commit; di dalam effect, activeElement sudah berpindah ke dalam dialog.
  const [trigger] = useState(() => document.activeElement)

  useEffect(() => {
    const panel = panelRef.current as HTMLDivElement
    const content = contentRef.current as HTMLDivElement

    if (!panel.contains(document.activeElement)) {
      ;(content.querySelector<HTMLElement>(FOCUSABLE) ?? panel).focus()
    }

    const { overflow } = document.body.style

    document.body.style.overflow = 'hidden'

    return () => {
      document.body.style.overflow = overflow

      if (trigger instanceof HTMLElement) trigger.focus()
    }
  }, [trigger])

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      // Hentikan agar dialog induk (event portal ikut naik di pohon React)
      // tidak ikut tertutup.
      event.stopPropagation()
      if (dismissible) onClose()

      return
    }

    if (event.key !== 'Tab') return

    event.stopPropagation()

    const panel = event.currentTarget
    const focusables = Array.from(
      panel.querySelectorAll<HTMLElement>(FOCUSABLE),
    )

    if (focusables.length === 0) {
      event.preventDefault()

      return
    }

    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    const active = document.activeElement

    if (event.shiftKey && (active === first || active === panel)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (active === last || active === panel)) {
      event.preventDefault()
      first.focus()
    }
  }

  // Latar tidak bisa difokus: tanpa preventDefault, menekannya memindah fokus
  // ke <body> dan keluar dari dialog.
  function handleBackdropMouseDown(event: MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) event.preventDefault()
  }

  function handleBackdropClick(event: MouseEvent<HTMLDivElement>) {
    if (dismissible && event.target === event.currentTarget) onClose()
  }

  const isSheet = variant === 'sheet'

  return (
    <div
      className={cx(
        'fixed inset-0 z-50 flex justify-center bg-slate-900/40',
        isSheet ? 'items-end' : 'items-center p-4',
      )}
      data-testid="dialog-backdrop"
      onClick={handleBackdropClick}
      onMouseDown={handleBackdropMouseDown}
    >
      <div
        aria-describedby={description ? descriptionId : undefined}
        aria-labelledby={titleId}
        aria-modal="true"
        className={cx(
          'flex max-h-[90dvh] w-full flex-col overflow-y-auto bg-white text-slate-900 shadow-xl outline-none',
          isSheet
            ? 'max-w-md rounded-t-2xl pb-[env(safe-area-inset-bottom)]'
            : 'max-w-sm rounded-xl',
        )}
        ref={panelRef}
        role={role}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-start gap-2 px-4 pt-4">
          <div className="flex flex-1 flex-col gap-1">
            <h2 className="text-lg font-semibold" id={titleId}>
              {title}
            </h2>
            {description ? (
              <p className="text-sm text-slate-600" id={descriptionId}>
                {description}
              </p>
            ) : null}
          </div>
          {dismissible ? (
            <button
              aria-label="Tutup"
              className={cx(
                '-mt-1 -mr-1 inline-flex size-11 items-center justify-center rounded-lg text-xl text-slate-500 hover:bg-slate-100',
                focusRing,
              )}
              type="button"
              onClick={onClose}
            >
              <span aria-hidden="true">×</span>
            </button>
          ) : null}
        </div>
        <div className="flex flex-col gap-4 px-4 py-4" ref={contentRef}>
          {children}
        </div>
        {footer ? (
          <div className="flex flex-col-reverse gap-2 px-4 pb-4 sm:flex-row sm:justify-end">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  )
}
