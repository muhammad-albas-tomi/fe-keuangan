export const lockNavigation = {
  /**
   * Muat ulang dokumen ke layar masuk (state memori ikut terbuang) dengan
   * pesan bahwa PIN salah terlalu sering.
   */
  toSignInPinLocked() {
    window.location.assign('/sign-in?pinLocked=1')
  },

  /** Muat ulang dokumen ke layar masuk setelah keluar manual. */
  toSignIn() {
    window.location.assign('/sign-in')
  },
}
