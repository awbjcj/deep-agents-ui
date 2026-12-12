/** The two approved screen marks include their own clear space. CSS picks
 * the correct one before hydration, including on the sign-in screen. */
export function AptivLogo() {
  return (
    <span
      className="aptiv-logo"
      translate="no"
    >
      <img
        className="auth-logo--light"
        src="/assets/aptiv_logo_color.svg"
        alt="Aptiv"
        width={100}
        height={23}
      />
      <img
        className="auth-logo--dark"
        src="/assets/aptiv_logo_rev_orange.svg"
        alt="Aptiv"
        width={100}
        height={23}
      />
    </span>
  );
}
