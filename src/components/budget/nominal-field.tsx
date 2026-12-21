import { useState } from 'react'

import { RupiahInput } from '#/components/ui'
import type { RupiahInputProps, RupiahRejectReason } from '#/components/ui'

const REJECT_MESSAGE: Record<RupiahRejectReason, string> = {
  invalid: 'Hanya angka bulat, tanpa koma atau huruf.',
  tooLarge: 'Nominal terlalu besar.',
}

export type NominalFieldProps = Omit<RupiahInputProps, 'onReject'>

/**
 * `RupiahInput` yang menjelaskan sendiri alasan ketikan ditolak (koma,
 * huruf, terlalu besar). Error dari pemanggil menang atas pesan tolak.
 */
export function NominalField({
  error,
  onValueChange,
  ...props
}: NominalFieldProps) {
  const [rejected, setRejected] = useState<RupiahRejectReason | null>(null)

  return (
    <RupiahInput
      {...props}
      error={error ?? (rejected ? REJECT_MESSAGE[rejected] : undefined)}
      onReject={setRejected}
      onValueChange={(value) => {
        setRejected(null)
        onValueChange(value)
      }}
    />
  )
}
