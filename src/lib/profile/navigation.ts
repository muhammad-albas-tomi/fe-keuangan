export const profileNavigation = {
  /**
   * Muat ulang dokumen ke layar masuk: seluruh state memori ikut terbuang.
   * `accountDeleted` memunculkan pesan "akun dihapus" di layar masuk.
   */
  toSignIn(options: { accountDeleted?: boolean } = {}) {
    window.location.assign(
      options.accountDeleted ? '/sign-in?deleted=1' : '/sign-in',
    )
  },
}
