# App móvil (Android)

`apps/mobile` es una app Expo (React Native) solo para el atleta y solo para
entrenar: ver las rutinas pendientes y ejecutarlas. No planea, no edita, no
muestra historial. Por ahora solo Android.

## Estado

- Hecho:
  - Login con correo y contraseña, con Google o con la sesión del navegador (ver "Autenticación").
  - Lista de rutinas pendientes de todos los equipos (`sessions.myPending`).
  - Vista previa de la sesión y botón para empezarla (`sessions.activate`) o continuarla.
  - Ejecutor de la rutina (`src/app/(app)/train/[id].tsx`), mismo flujo que el de la
    web: serie en curso → descanso → siguiente serie → pantalla final
    (`sessions.recordSet`, `sessions.completeMySession`). Incluye series por
    repeticiones, por tiempo y "las que puedas", circuitos por rondas, peso por %RM,
    indicaciones del coach y "ver toda la rutina".
  - Lo nativo: pantalla siempre encendida mientras se entrena (`expo-keep-awake`),
    pitidos 3-2-1 y alarma al terminar (`expo-audio`, se mezclan con la música y se
    pueden silenciar), vibración (`expo-haptics`) y una notificación del sistema si
    el descanso o una serie por tiempo termina con la app en segundo plano
    (`expo-notifications`, canal "Temporizador de entrenamiento").
  - Celebración al terminar la rutina (`src/components/workout/finish-celebration.tsx`,
    ~2,5 s): un anillo se llena con las series hechas, vuela al punto de hoy de la
    tarjeta "Esta semana" y la racha cuenta +1. Usa `sessions.myMomentum` (se invalida
    al completar la sesión) con `lib/momentum.ts`: "antes" = historial sin la sesión
    recién terminada, "después" = con ella. Todo es transform/opacity (más el
    `strokeDashoffset` del anillo) con Reanimated en el hilo de UI. Un toque salta al
    final; con movimiento reducido solo hay un fundido de 250 ms. Hápticos: Light al
    terminar, Success al cerrar el anillo, Medium al aterrizar hoy.
  - Mismas fuentes (Inter y Barlow Condensed) y colores que la web.
  - Videos de los ejercicios (`src/components/workout/video.tsx`): miniatura en
    las tarjetas con "Ver cómo se hace" (video a pantalla completa con la
    descripción) y reproductor en la serie en curso. Es el embed de YouTube dentro
    de un `react-native-webview`; YouTube exige un Referer, así que la página del
    iframe se carga con origen `https://com.atleta.app` (el id del paquete). Las
    URLs de YouTube salen de `@atleta/db/youtube`, igual que en la web.
  - Notificaciones push cuando el entrenador asigna un entrenamiento (FCM, `src/lib/push.ts`; ver [notificaciones.md](notificaciones.md)). Hace falta `google-services.json` en el build.
  - Resistencia (natación, ciclismo y carrera; flag `endurance`, D55): las sesiones salen en el día con tarjeta propia
    (`src/components/endurance/tile.tsx`) y al tocarlas `session/[id]` muestra la vista de solo lectura
    (`session-view.tsx`: barra de intensidad, secciones, notas, "Marcar como terminado" con RPE y comentario en
    `finish-sheet.tsx`, vía `sessions.completeMySession`). "Mis zonas" está en el Perfil (`my-zones.tsx`, `zones.list`).
    Sin ejecutor ni temporizadores. Los cálculos puros viven en `src/lib/endurance.ts` y el formato en `@atleta/endurance`
    (dependencia del workspace; el workflow del APK también se dispara con cambios en `packages/endurance`). La navegación
    no cambia: no hay rutas nuevas.
- Siguiente: cola offline para las series registradas.

Los temporizadores se calculan con la hora de fin, no restando segundos, así que
siguen siendo exactos si el teléfono se bloquea. En Android 14+ el sistema puede
retrasar un poco la notificación si no se concede "Alarmas y recordatorios" a la
app; con la pantalla encendida (lo normal durante la rutina) no afecta.

Los sonidos (`assets/sounds/*.wav`) son tonos generados; `rest_end.wav` también es
el sonido de la notificación (empaquetado por el plugin de `expo-notifications`).

## Correr en local

1. Levanta la API (`pnpm dev:api`) con su base de datos.
2. `cp apps/mobile/.env.example apps/mobile/.env` y ajusta `EXPO_PUBLIC_API_URL`
   (emulador: `http://10.0.2.2:3001`; teléfono: la IP de tu equipo en la red local).
3. `pnpm --filter @atleta/mobile start` y abre con Expo Go o el emulador (`a`).

Chequeos: `pnpm --filter @atleta/mobile typecheck`.

## Autenticación

La app usa el cliente de `@better-auth/expo`: guarda la cookie de sesión en
`expo-secure-store` y la manda en cada llamada tRPC (`src/lib/trpc.tsx`).

Como la app no envía cabecera `Origin`, el cliente manda `expo-origin: atleta://`
(`atleta-testing://` en la app de testing) y la API la copia a `origin`
(`apps/api/src/services/mobile-origin.ts`) para validarla contra `trustedOrigins`.
La API no instala `@better-auth/expo`: pnpm le resolvería Expo y React Native como
peers y la imagen de Docker de la API crecería ~370 MB.

### Google y sesión del navegador

El login tiene, además del correo, **Continuar con Google** y **Usar la sesión del
navegador**. Ninguno hace OAuth desde la app: el estado OAuth de Google vive en una
cookie del dominio web (`BETTER_AUTH_URL`), así que todo pasa por la web y la app
recibe un código de un solo uso (`apps/api/src/services/mobile-handoff.ts`,
`apps/web/src/app/(auth)/app-login/page.tsx`, `signInWithBrowser` en `src/lib/auth.ts`):

1. La app genera un verifier PKCE y abre en una pestaña del navegador (Custom Tab,
   comparte cookies con Chrome) `API/api/auth/mobile-handoff/start?mode&challenge&return`,
   que redirige a `WEB/app-login`. Así la app no necesita conocer la URL del web.
2. `/app-login`:
   - `mode=google`: va directo a Google (aunque el navegador tenga otra sesión) y al
     volver sigue sin preguntar.
   - `mode=browser`: con sesión en el navegador muestra la cuenta y pide confirmar
     ("Usar otra cuenta" cierra la del navegador); sin sesión pasa por `/login`
     (Google o correo) y vuelve sola.
3. La web llama a `POST /mobile-handoff/create` (con su sesión, el challenge y
   `return`) y navega al `return` con el código: `atleta://auth?code=…`. Si Chrome no
   abre la app solo, queda el botón "Volver a la app".
4. La app llama a `POST /mobile-handoff/exchange` con el código y el verifier: la API
   crea una sesión **nueva** para la app (la del navegador no se toca) y el plugin de
   Expo guarda la cookie.

El código vence en 2 minutos, se borra al primer intento (bien o mal) y no sirve sin
el verifier, que nunca sale de la app. La API solo devuelve códigos a `atleta:`,
`atleta-testing:` y, fuera de producción, `exp:` (Expo Go). `+native-intent.tsx` evita
que el router trate `atleta://auth` como pantalla. No hace falta configurar nada
nuevo: usa el mismo `GOOGLE_CLIENT_ID` y la misma URI de redirección del web. Las
cuentas nuevas creadas con Google entran directo, igual que en la web.

El registro y la verificación de correo siguen en la web.

## Build (APK de prueba)

El workflow `.github/workflows/android-apk.yml` compila un APK apuntando a la API
de testing y lo publica como pre-release de GitHub (`android-preview-<n>`). Corre
en cada push a `testing` que toque `apps/mobile`, o a mano desde Actions (el de
producción sale de `master`, ver `android-apk-production.yml`). Al terminar (bien o mal) avisa por Telegram si existen los secretos `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID` de GitHub Actions (los mismos del bot de la API); sin ellos se omite. Va firmado con la llave de depuración: sirve para instalar a mano, no
para la tienda. Para que el login funcione, la API de testing debe tener los
cambios de la app desplegados.

### Testing y producción a la vez en el teléfono

Son dos apps distintas, así que se pueden instalar juntas (cada una con su sesión y sus datos):

| | Identificador | Nombre | Ícono | API |
|---|---|---|---|---|
| Producción | `com.atleta.app` | Atleta | `assets/` | producción |
| Testing | `com.atleta.app.testing` | Atleta Test | `assets/testing/` (franja ámbar «TESTING») | testing |

`app.config.ts` parte de `app.json` y, con `APP_VARIANT=testing` (lo define el workflow
`android-apk.yml`), cambia identificador, nombre, íconos y esquema (`atleta-testing`, para
que la vuelta del login con navegador o Google abra la app correcta; la API acepta
ambos en `trustedOrigins`). Los íconos de testing se generan con `python3 apps/mobile/scripts/testing-icons.py`
a partir de los de `assets/`; hay que volver a correrlo cuando cambien. Los íconos
actuales son los de la plantilla de Expo (provisionales).

Alternativa con EAS: `eas.json` tiene el perfil `preview`, que genera un APK instalable:
`npx eas-cli@latest build --platform android --profile preview`
(requiere cuenta de Expo). El paquete Android de producción es `com.atleta.app`.

## Deploys

La API y la web no copian `apps/mobile` en sus Dockerfiles. En Railway conviene
configurar "watch paths" para que un commit que solo toca `apps/mobile` no
redespliegue la API ni la web.
