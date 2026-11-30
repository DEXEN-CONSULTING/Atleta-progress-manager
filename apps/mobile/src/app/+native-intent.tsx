// atleta://auth?code=… es la vuelta del login con el navegador o Google: lo consume
// signInWithBrowser (lib/auth.ts), no es una pantalla. Sin esto el router mostraría "no encontrada".
const AUTH_RETURN = /(^|:\/\/|\/)auth(\?|$)/

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  return AUTH_RETURN.test(path) ? "/" : path
}
